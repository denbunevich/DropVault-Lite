import type { Prisma, PrismaClient } from '@prisma/client';
import { AppError } from '../../core/errors';

export type ReservationWithOffer = Prisma.ReservationGetPayload<{
  include: { offer: { include: { game: true } } };
}>;

interface ReserveInput {
  playerId: string;
  offerId: string;
  quantity: number;
  ttlMinutes: number;
  now: Date;
}

interface DueReservationRow {
  id: string;
  offerId: string;
  quantity: number;
}

export class ReservationRepository {
  private readonly db: PrismaClient;

  constructor(db: PrismaClient) {
    this.db = db;
  }

  reserve(input: ReserveInput): Promise<ReservationWithOffer> {
    const { playerId, offerId, quantity, ttlMinutes, now } = input;

    return this.db.$transaction(async (tx) => {
      await this.expireOfferInTx(tx, offerId, now);

      const offer = await tx.offer.findUnique({ where: { id: offerId } });
      if (!offer) {
        throw new AppError(404, 'OFFER_NOT_FOUND', 'Offer not found');
      }
      if (offer.opensAt > now) {
        throw new AppError(409, 'OFFER_NOT_OPEN', 'Offer is not open yet');
      }

      // Conditional claim: the row lock serialises concurrent buyers and the
      // re-checked WHERE clause sees committed counters, so stock can never
      // go negative. The CHECK constraint is the second line of defence.
      const claimed = await tx.$queryRaw<Array<{ reservedUnits: number }>>`
        UPDATE "Offer"
        SET "reservedUnits" = "reservedUnits" + ${quantity}
        WHERE id = ${offerId}::uuid
          AND "opensAt" <= ${now}
          AND "reservedUnits" + "soldUnits" + ${quantity} <= "stockUnits"
        RETURNING "reservedUnits"
      `;

      if (claimed.length === 0) {
        throw new AppError(409, 'NOT_ENOUGH_STOCK', 'Not enough stock');
      }

      return tx.reservation.create({
        data: {
          playerId,
          offerId,
          quantity,
          expiresAt: new Date(now.getTime() + ttlMinutes * 60_000),
        },
        include: { offer: { include: { game: true } } },
      });
    });
  }

  findForPlayer(id: string, playerId: string): Promise<ReservationWithOffer | null> {
    return this.db.reservation.findFirst({
      where: { id, playerId },
      include: { offer: { include: { game: true } } },
    });
  }

  async expireOfferInTx(
    tx: Prisma.TransactionClient,
    offerId: string,
    now: Date,
  ): Promise<number> {
    const due = await tx.$queryRaw<DueReservationRow[]>`
      SELECT id, "offerId", quantity
      FROM "Reservation"
      WHERE "offerId" = ${offerId}::uuid
        AND status = 'ACTIVE'
        AND "expiresAt" <= ${now}
      ORDER BY "expiresAt" ASC
      FOR UPDATE SKIP LOCKED
    `;

    await this.release(tx, due);
    return due.length;
  }

  expireDue(now: Date, limit = 100): Promise<number> {
    return this.db.$transaction(async (tx) => {
      const due = await tx.$queryRaw<DueReservationRow[]>`
        SELECT id, "offerId", quantity
        FROM "Reservation"
        WHERE status = 'ACTIVE'
          AND "expiresAt" <= ${now}
        ORDER BY "expiresAt" ASC
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
      `;

      await this.release(tx, due);
      return due.length;
    });
  }

  /**
   * Marks locked rows EXPIRED and returns their units to every affected offer.
   * `SKIP LOCKED` only hides rows another transaction is already changing, so
   * the totals stay consistent with the `CHECK` constraint.
   */
  private async release(
    tx: Prisma.TransactionClient,
    rows: DueReservationRow[],
  ): Promise<void> {
    if (rows.length === 0) {
      return;
    }

    await tx.reservation.updateMany({
      where: { id: { in: rows.map((row) => row.id) } },
      data: { status: 'EXPIRED' },
    });

    const unitsByOffer = new Map<string, number>();
    for (const row of rows) {
      unitsByOffer.set(
        row.offerId,
        (unitsByOffer.get(row.offerId) ?? 0) + row.quantity,
      );
    }

    for (const [offerId, units] of unitsByOffer) {
      await tx.offer.update({
        where: { id: offerId },
        data: { reservedUnits: { decrement: units } },
      });
    }
  }
}
