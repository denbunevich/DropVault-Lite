import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import type { ReservationDto } from '@dropvault/shared';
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
