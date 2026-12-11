import { randomBytes, timingSafeEqual } from 'node:crypto';
import { Prisma, type Payment, type PrismaClient } from '@prisma/client';
import type {
  PaymentDto,
  PaymentStatusDto,
  PublicPaymentDto,
} from '@dropvault/shared';
import type { Clock } from '../../core/clock';
import { AppError } from '../../core/errors';
import type { ReservationService } from '../reservations/reservations.service';
import { PaymentRepository } from './payments.repository';
import {
  paymentNotFound,
  paymentNotPending,
  reservationExpired,
} from './payments.schemas';

export type WebhookOutcome =
  | 'CONFIRMED'
  | 'FAILED'
  | 'DUPLICATE'
  | 'LATE_SUCCEEDED'
  | 'ALREADY_CONFIRMED';

function tokensMatch(expected: string, provided: string): boolean {
  const expectedBuffer = Buffer.from(expected);
  const providedBuffer = Buffer.from(provided);

  if (expectedBuffer.length !== providedBuffer.length) {
    return false;
  }

  return timingSafeEqual(expectedBuffer, providedBuffer);
}

export class PaymentService {
  private readonly repository: PaymentRepository;
  private readonly clock: Clock;
  private readonly reservationService: ReservationService;
  private readonly providerBaseUrl: string;

  constructor(deps: {
    db: PrismaClient;
    clock: Clock;
    reservationService: ReservationService;
    providerBaseUrl: string;
  }) {
    this.repository = new PaymentRepository(deps.db);
    this.clock = deps.clock;
    this.reservationService = deps.reservationService;
    this.providerBaseUrl = deps.providerBaseUrl;
  }

  async start(playerId: string, reservationId: string): Promise<PaymentDto> {
    const reservation = await this.repository.findReservationForPlayer(
      reservationId,
      playerId,
    );
    if (!reservation) {
      throw new AppError(
        404,
        'RESERVATION_NOT_FOUND',
        'Reservation not found',
      );
    }

    await this.reservationService.expireDue();

    const now = this.clock.now();
    if (reservation.status !== 'ACTIVE' || reservation.expiresAt <= now) {
      throw reservationExpired();
    }

    const existing =
      await this.repository.findPaymentByReservationId(reservationId);
    if (existing) {
      if (existing.status !== 'PENDING') {
        throw paymentNotPending();
      }

      return this.toPaymentDto(existing);
    }

    try {
      const payment = await this.repository.createPayment({
        reservationId,
        playerId,
        amountCents: reservation.offer.priceCents * reservation.quantity,
        currency: reservation.offer.currency,
        providerToken: randomBytes(24).toString('base64url'),
      });

      return this.toPaymentDto(payment);
    } catch (error) {
      // A concurrent start for the same reservation can win the create
      // race; reuse its payment instead of surfacing the unique violation.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const raced =
          await this.repository.findPaymentByReservationId(reservationId);
        if (raced?.status === 'PENDING') {
          return this.toPaymentDto(raced);
        }
        if (raced) {
          throw paymentNotPending();
        }
      }

      throw error;
    }
  }

  async getPublic(paymentId: string, token: string): Promise<PublicPaymentDto> {
    const payment = await this.repository.findPublicById(paymentId);
    if (!payment || !tokensMatch(payment.providerToken, token)) {
      throw paymentNotFound();
    }

    return {
      id: payment.id,
      amountCents: payment.amountCents,
      currency: payment.currency,
      status: payment.status,
      offerName: payment.reservation.offer.name,
      quantity: payment.reservation.quantity,
      reservationExpiresAt: payment.reservation.expiresAt.toISOString(),
    };
  }

  async status(playerId: string, paymentId: string): Promise<PaymentStatusDto> {
    const payment = await this.repository.findStatusForPlayer(
      paymentId,
      playerId,
    );
    if (!payment) {
      throw paymentNotFound();
    }

    return {
      id: payment.id,
      status: payment.status,
      orderId: payment.reservation.order?.id ?? null,
    };
  }

  async handleWebhook(input: {
    eventId: string;
    paymentId: string;
    type: 'payment.succeeded' | 'payment.failed';
    occurredAt: string;
  }): Promise<WebhookOutcome> {
    return this.repository.handleWebhook({
      ...input,
      now: this.clock.now(),
    });
  }

  private toPaymentDto(payment: Payment): PaymentDto {
    return {
      id: payment.id,
      reservationId: payment.reservationId,
      amountCents: payment.amountCents,
      currency: payment.currency,
      status: payment.status,
      payUrl: `${this.providerBaseUrl}/pay/${payment.id}?token=${payment.providerToken}`,
    };
  }
}
