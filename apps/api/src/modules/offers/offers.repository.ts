import type { Prisma, PrismaClient } from '@prisma/client';
import type { OfferCategory } from '@dropvault/shared';

export interface OfferFilters {
  search?: string;
  gameId?: string;
  category?: OfferCategory;
  opensFrom?: Date;
  opensTo?: Date;
  liveOnly?: boolean;
}

export type OfferWithGame = Prisma.OfferGetPayload<{ include: { game: true } }>;

export async function findOffers(
  db: PrismaClient,
  filters: OfferFilters,
): Promise<OfferWithGame[]> {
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
  if (Object.keys(opensAt).length > 0) {
    where.opensAt = opensAt;
  }

  return db.offer.findMany({
    where,
    include: { game: true },
    orderBy: { opensAt: 'asc' },
  });
}

export async function findOfferById(
  db: PrismaClient,
  id: string,
): Promise<OfferWithGame | null> {
  return db.offer.findUnique({
    where: { id },
    include: { game: true },
  });
}
