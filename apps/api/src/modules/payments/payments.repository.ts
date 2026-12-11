import type {
  Offer,
  Order,
  Payment,
  PrismaClient,
  Reservation,
} from '@prisma/client';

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
}
