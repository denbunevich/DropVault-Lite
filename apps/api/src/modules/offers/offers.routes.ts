import type { FastifyInstance } from 'fastify';
import { AppError } from '../../core/errors';
import { invalidQuery, offerIdSchema, offersQuerySchema } from './offers.schemas';
import type { OffersService } from './offers.service';

export async function registerOfferRoutes(
  app: FastifyInstance,
  deps: { offersService: OffersService },
): Promise<void> {
  app.get('/api/offers', async (request) => {
    const parsed = offersQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      throw invalidQuery();
    }

    const offers = await deps.offersService.list(parsed.data);
    return { offers };
  });

  app.get<{ Params: { id: string } }>('/api/offers/:id', async (request) => {
    const parsedId = offerIdSchema.safeParse(request.params.id);
    if (!parsedId.success) {
      throw invalidQuery();
    }

    const offer = await deps.offersService.getById(parsedId.data);
    if (!offer) {
      throw new AppError(404, 'OFFER_NOT_FOUND', 'Offer not found');
    }

    return { offer };
  });
}
