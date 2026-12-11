import { Prisma, type Offer, type Order, type Payment, type PrismaClient, type Reservation } from '@prisma/client';
import type { WebhookOutcome } from './payments.service';
import { paymentNotFound } from './payments.schemas';

export type ReservationWithOffer = Reservation & { offer: Offer };

export type PaymentWithReservationAndOffer = Payment & {
  reservation: Reservation & { offer: Offer };
};

export type PaymentWithOrder = Payment & {
  reservation: Reservation & { order: Order | null };
};

interface CreatePaymentInput {
  reservationId: string;
  playerId: string;
  amountCents: number;
  currency: string;
  providerToken: string;
}

interface HandleWebhookInput {
  eventId: string;
  paymentId: string;
  type: 'payment.succeeded' | 'payment.failed';
  occurredAt: string;
  now: Date;
}

interface LockedReservationRow {
  id: string;
  playerId: string;
  offerId: string;
  quantity: number;
  status: 'ACTIVE' | 'CONFIRMED' | 'EXPIRED';
  expiresAt: Date;
}

export class PaymentRepository {
  private readonly db: PrismaClient;

  constructor(db: PrismaClient) {
    this.db = db;
  }

  findReservationForPlayer(
    reservationId: string,
    playerId: string,
  ): Promise<ReservationWithOffer | null> {
    return this.db.reservation.findFirst({
      where: { id: reservationId, playerId },
      include: { offer: true },
    });
  }

  findPaymentByReservationId(reservationId: string): Promise<Payment | null> {
    return this.db.payment.findUnique({ where: { reservationId } });
  }

  createPayment(input: CreatePaymentInput): Promise<Payment> {
    return this.db.payment.create({ data: input });
  }

  findPublicById(
    paymentId: string,
  ): Promise<PaymentWithReservationAndOffer | null> {
    return this.db.payment.findUnique({
      where: { id: paymentId },
      include: { reservation: { include: { offer: true } } },
    });
  }

  findStatusForPlayer(
    paymentId: string,
    playerId: string,
  ): Promise<PaymentWithOrder | null> {
    return this.db.payment.findFirst({
      where: { id: paymentId, playerId },
      include: { reservation: { include: { order: true } } },
    });
  }

  async handleWebhook(input: HandleWebhookInput): Promise<WebhookOutcome> {
    try {
      return await this.db.$transaction(async (tx) => {
        const existingEvent = await tx.paymentEvent.findUnique({
          where: { providerEventId: input.eventId },
        });
        if (existingEvent) {
          return 'DUPLICATE' as const;
        }

        const payment = await tx.payment.findUnique({
          where: { id: input.paymentId },
        });
        if (!payment) {
          throw paymentNotFound();
        }

        // Locking the reservation row serializes concurrent webhooks for
        // this payment (one payment per reservation) and makes the status
        // read below authoritative. Expiry uses SKIP LOCKED, so it simply
        // skips a row locked here.
        const lockedRows = await tx.$queryRaw<LockedReservationRow[]>`
          SELECT id, "playerId", "offerId", quantity, status, "expiresAt"
          FROM "Reservation"
          WHERE id = ${payment.reservationId}::uuid
          FOR UPDATE
        `;
        const reservation = lockedRows[0];
        if (!reservation) {
          throw paymentNotFound();
        }

        await tx.paymentEvent.create({
          data: {
            providerEventId: input.eventId,
            paymentId: input.paymentId,
            type: input.type,
            payload: {
              eventId: input.eventId,
              paymentId: input.paymentId,
              type: input.type,
              occurredAt: input.occurredAt,
            },
          },
        });

        const succeeded = input.type === 'payment.succeeded';

        if (reservation.status === 'CONFIRMED') {
          return 'ALREADY_CONFIRMED' as const;
        }

        const isDue =
          reservation.status === 'ACTIVE' &&
          reservation.expiresAt <= input.now;

        if (reservation.status === 'EXPIRED' || isDue) {
          if (isDue) {
            await tx.reservation.update({
              where: { id: reservation.id },
              data: { status: 'EXPIRED' },
            });
            await tx.offer.update({
              where: { id: reservation.offerId },
              data: { reservedUnits: { decrement: reservation.quantity } },
            });
          }

          await tx.payment.update({
            where: { id: payment.id },
            data: { status: succeeded ? 'LATE_SUCCEEDED' : 'FAILED' },
          });

          return (succeeded ? 'LATE_SUCCEEDED' : 'FAILED') as
            | 'LATE_SUCCEEDED'
            | 'FAILED';
        }

        if (!succeeded) {
          await tx.reservation.update({
            where: { id: reservation.id },
            data: { status: 'EXPIRED' },
          });
          await tx.offer.update({
            where: { id: reservation.offerId },
            data: { reservedUnits: { decrement: reservation.quantity } },
          });
          await tx.payment.update({
            where: { id: payment.id },
            data: { status: 'FAILED' },
          });

          return 'FAILED' as const;
        }

        const claimed = await tx.offer.updateMany({
          where: {
            id: reservation.offerId,
            reservedUnits: { gte: reservation.quantity },
          },
          data: {
            soldUnits: { increment: reservation.quantity },
            reservedUnits: { decrement: reservation.quantity },
          },
        });
        if (claimed.count === 0) {
          throw new Error(
            `Cannot confirm reservation ${reservation.id}: reservedUnits below quantity`,
          );
        }

        await tx.order.create({
          data: {
            reservationId: reservation.id,
            playerId: reservation.playerId,
            offerId: reservation.offerId,
            quantity: reservation.quantity,
            amountCents: payment.amountCents,
            currency: payment.currency,
          },
        });
        await tx.reservation.update({
          where: { id: reservation.id },
          data: { status: 'CONFIRMED', confirmedAt: input.now },
        });
        await tx.payment.update({
          where: { id: payment.id },
          data: { status: 'SUCCEEDED' },
        });

        return 'CONFIRMED' as const;
      });
    } catch (error) {
      // A concurrent delivery with the same event id can race past the
      // pre-check above; the unique constraint is the final line of defence.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return 'DUPLICATE';
      }

      throw error;
    }
  }
}
