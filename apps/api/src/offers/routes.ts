import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AppError } from '../errors';
import { getOfferById, listGames, listOffers, type OfferFilters } from './repository';

const ISO_DATE_TIME =
  /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

function parseIsoDate(value: string): Date | null {
  const match = ISO_DATE_TIME.exec(value);
  if (!match) {
    return null;
  }

  const [, year, month, day, hour, minute, second, zone] = match;
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);

  // Reject impossible calendar dates (e.g. Feb 31) that Date would roll over.
  const calendarDay = new Date(Date.UTC(y, m - 1, d));
  if (
    calendarDay.getUTCFullYear() !== y ||
    calendarDay.getUTCMonth() !== m - 1 ||
    calendarDay.getUTCDate() !== d
  ) {
    return null;
  }
  if (
    hour !== undefined &&
    (Number(hour) > 23 || Number(minute) > 59 || Number(second ?? 0) > 59)
  ) {
    return null;
  }

  // Date-only means UTC midnight; a zone-less time is read as UTC too.
  const normalized =
    hour === undefined ? `${value}T00:00:00.000Z` : zone ? value : `${value}Z`;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
}

const dateParam = z.string().transform((value, ctx) => {
  const date = parseIsoDate(value);
  if (!date) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Invalid date',
      path: [],
    });
    return z.NEVER;
  }
  return date;
});

const offersQuerySchema = z.object({
  search: z.string().optional(),
  gameId: z.string().uuid().optional(),
  category: z.enum(['CURRENCY_PACK', 'SKIN', 'BUNDLE']).optional(),
  opensFrom: dateParam.optional(),
  opensTo: dateParam.optional(),
  liveOnly: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});

function invalidQuery(): AppError {
  return new AppError(400, 'INVALID_QUERY', 'Invalid query parameters');
}

export async function registerOfferRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/offers', async (request) => {
    const parsed = offersQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      throw invalidQuery();
    }

    const filters: OfferFilters = parsed.data;
    const offers = await listOffers(app.db, filters, app.clock.now());
    return { offers };
  });

  app.get<{ Params: { id: string } }>('/api/offers/:id', async (request) => {
    const parsedId = z.string().uuid().safeParse(request.params.id);
    if (!parsedId.success) {
      throw invalidQuery();
    }

    const offer = await getOfferById(app.db, parsedId.data, app.clock.now());
    if (!offer) {
      throw new AppError(404, 'OFFER_NOT_FOUND', 'Offer not found');
    }

    return { offer };
  });

  app.get('/api/games', async () => {
    const games = await listGames(app.db);
    return { games };
  });
}
