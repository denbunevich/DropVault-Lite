import type { Prisma, PrismaClient } from '@prisma/client';
import type { GameDto, OfferCategory, OfferDto } from '@dropvault/shared';

export interface OfferFilters {
  search?: string;
  gameId?: string;
  category?: OfferCategory;
  opensFrom?: Date;
  opensTo?: Date;
  liveOnly?: boolean;
}

type OfferWithGame = Prisma.OfferGetPayload<{ include: { game: true } }>;

export function toOfferDto(offer: OfferWithGame, now: Date): OfferDto {
  return {
    id: offer.id,
    slug: offer.slug,
    name: offer.name,
    game: { id: offer.game.id, slug: offer.game.slug, name: offer.game.name },
    category: offer.category,
    priceCents: offer.priceCents,
    currency: offer.currency,
    opensAt: offer.opensAt.toISOString(),
    stockUnits: offer.stockUnits,
    reservedUnits: offer.reservedUnits,
    soldUnits: offer.soldUnits,
    availableUnits: Math.max(
      0,
      offer.stockUnits - offer.reservedUnits - offer.soldUnits,
    ),
    isLive: offer.opensAt <= now,
  };
}

export async function listOffers(
  db: PrismaClient,
  filters: OfferFilters,
  now: Date,
): Promise<OfferDto[]> {
  const where: Prisma.OfferWhereInput = {};

  if (filters.search) {
    where.name = { contains: filters.search, mode: 'insensitive' };
  }
  if (filters.gameId) {
    where.gameId = filters.gameId;
  }
  if (filters.category) {
    where.category = filters.category;
  }

  const opensAt: Prisma.DateTimeFilter = {};
  if (filters.opensFrom) {
    opensAt.gte = filters.opensFrom;
  }
  if (filters.opensTo) {
    opensAt.lte = filters.opensTo;
  }
  if (filters.liveOnly) {
    // Live means opened by `now`; keep an earlier explicit opensTo bound.
    const liveUpperBound =
      filters.opensTo && filters.opensTo < now ? filters.opensTo : now;
    opensAt.lte = liveUpperBound;
  }
  if (Object.keys(opensAt).length > 0) {
    where.opensAt = opensAt;
  }

  const offers = await db.offer.findMany({
    where,
    include: { game: true },
    orderBy: { opensAt: 'asc' },
  });

  return offers.map((offer) => toOfferDto(offer, now));
}

export async function getOfferById(
  db: PrismaClient,
  id: string,
  now: Date,
): Promise<OfferDto | null> {
  const offer = await db.offer.findUnique({
    where: { id },
    include: { game: true },
  });

  return offer ? toOfferDto(offer, now) : null;
}

export async function listGames(db: PrismaClient): Promise<GameDto[]> {
  const games = await db.game.findMany({ orderBy: { name: 'asc' } });
  return games.map((game) => ({ id: game.id, slug: game.slug, name: game.name }));
}
