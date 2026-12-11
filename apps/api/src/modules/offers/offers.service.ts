import type { PrismaClient } from '@prisma/client';
import type { Clock } from '../../core/clock';
import type { OfferDto } from '@dropvault/shared';
import { findOfferById, findOffers } from './offers.repository';
import type { OfferFilters } from './offers.repository';
import { toOfferDto } from './offers.mapper';

export type { OfferFilters } from './offers.repository';

export class OffersService {
  private readonly db: PrismaClient;
  private readonly clock: Clock;

  constructor(deps: { db: PrismaClient; clock: Clock }) {
    this.db = deps.db;
    this.clock = deps.clock;
  }

  async list(filters: OfferFilters): Promise<OfferDto[]> {
    const now = this.clock.now();
    const effectiveFilters = filters.liveOnly
      ? {
          ...filters,
          opensTo: filters.opensTo && filters.opensTo < now ? filters.opensTo : now,
        }
      : filters;

    const offers = await findOffers(this.db, effectiveFilters);
    return offers.map((offer) => toOfferDto(offer, now));
  }

  async getById(id: string): Promise<OfferDto | null> {
    const now = this.clock.now();
    const offer = await findOfferById(this.db, id);
    return offer ? toOfferDto(offer, now) : null;
  }
}
