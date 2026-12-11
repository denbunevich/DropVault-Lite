import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import type { PaymentDto, ReservationDto } from '@dropvault/shared';
import { buildApp } from '../src/app';
import { type Clock, systemClock } from '../src/core/clock';
import { config } from '../src/core/config';
import { ReservationService } from '../src/modules/reservations/reservations.service';
import { db } from './db';

export interface TestContext {
  app: FastifyInstance;
  db: PrismaClient;
  clock: Clock;
  reservationService: ReservationService;
}

export async function createTestContext(
  opts: { clock?: Clock; ttlMinutes?: number } = {},
): Promise<TestContext> {
  const clock = opts.clock ?? systemClock;
  const ttlMinutes = opts.ttlMinutes ?? config.reservationTtlMinutes;

  const app = await buildApp({ db, clock, reservationTtlMinutes: ttlMinutes });
  const reservationService = new ReservationService({ db, clock, ttlMinutes });

  return { app, db, clock, reservationService };
}

export async function reserveAs(
  app: FastifyInstance,
  token: string,
  offerId: string,
  quantity: number,
): Promise<ReservationDto> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/reservations',
    payload: { offerId, quantity },
    cookies: { dv_session: token },
  });

  if (res.statusCode !== 201) {
    throw new Error(`reserveAs failed: ${res.statusCode} ${res.body}`);
  }

  return res.json().reservation;
}

export async function startPayment(
  app: FastifyInstance,
  token: string,
  reservationId: string,
): Promise<PaymentDto> {
  const res = await app.inject({
    method: 'POST',
    url: `/api/reservations/${reservationId}/payment`,
    cookies: { dv_session: token },
  });

  if (res.statusCode !== 201) {
    throw new Error(`startPayment failed: ${res.statusCode} ${res.body}`);
  }

  return res.json().payment;
}

export function tokenFromPayUrl(payUrl: string): string {
  const token = new URL(payUrl).searchParams.get('token');
  if (!token) {
    throw new Error(`payUrl has no token: ${payUrl}`);
  }

  return token;
}

export interface WebhookInput {
  eventId: string;
  paymentId: string;
  type: 'payment.succeeded' | 'payment.failed';
  occurredAt?: string;
}

export async function postWebhook(app: FastifyInstance, input: WebhookInput) {
  return app.inject({
    method: 'POST',
    url: '/webhooks/payments',
    payload: {
      eventId: input.eventId,
      paymentId: input.paymentId,
      type: input.type,
      occurredAt: input.occurredAt ?? '2026-12-10T12:00:00.000Z',
    },
  });
}
