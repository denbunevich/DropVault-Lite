import type { Prisma, PrismaClient } from '@prisma/client';

export type OrderWithOfferGame = Prisma.OrderGetPayload<{
  include: { offer: { include: { game: true } } };
}>;

export function findPurchasesByPlayer(
  db: PrismaClient,
  playerId: string,
): Promise<OrderWithOfferGame[]> {
  return db.order.findMany({
    where: { playerId },
    include: { offer: { include: { game: true } } },
    orderBy: { createdAt: 'desc' },
  });
}
