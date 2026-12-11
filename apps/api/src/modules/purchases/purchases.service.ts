import type { PrismaClient } from '@prisma/client';
import type { OrderDto } from '@dropvault/shared';
import { toOrderDto } from './purchases.mapper';
import { findPurchasesByPlayer } from './purchases.repository';

export class PurchasesService {
  private readonly db: PrismaClient;

  constructor(deps: { db: PrismaClient }) {
    this.db = deps.db;
  }

  async list(playerId: string): Promise<OrderDto[]> {
    const orders = await findPurchasesByPlayer(this.db, playerId);
    return orders.map(toOrderDto);
  }
}
