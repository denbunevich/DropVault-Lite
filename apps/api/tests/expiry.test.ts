import type { Offer } from '@prisma/client';
import type { FastifyBaseLogger } from 'fastify';
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startExpirySweeper } from '../src/modules/reservations/reservations.expiry';
import type { ReservationService } from '../src/modules/reservations/reservations.service';
import { db, resetDb } from './db';
import { createOffer, createPlayerWithSession } from './factories';
import { FakeClock } from './fake-clock';
import { createTestContext, reserveAs } from './helpers';
import type { TestContext } from './helpers';

const T0 = new Date('2026-12-10T12:00:00Z');
const MINUTE = 60_000;
const TTL_MS = 5 * MINUTE;

describe('Reservation expiry', () => {
  let ctx: TestContext;
  let clock: FakeClock;
  let token: string;
  let offer: Offer;

  beforeEach(async () => {
    await resetDb();
    clock = new FakeClock(T0);
    ctx = await createTestContext({ clock, ttlMinutes: 5 });
    ({ token } = await createPlayerWithSession(db, `expiry-${randomUUID()}`));
    offer = await createOffer(db, {
      stockUnits: 5,
      opensAt: new Date(T0.getTime() - MINUTE),
    });
  });

  it('keeps an active reservation until its TTL passes', async () => {
    const reservation = await reserveAs(ctx.app, token, offer.id, 2);

    clock.advance(TTL_MS - 1);
    const offers = await ctx.app.inject({ url: '/api/offers' });
    expect(offers.statusCode).toBe(200);
    expect(offers.json().offers[0].availableUnits).toBe(3);

    const row = await db.reservation.findUniqueOrThrow({ where: { id: reservation.id } });
    expect(row.status).toBe('ACTIVE');
    const fresh = await db.offer.findUniqueOrThrow({ where: { id: offer.id } });
    expect(fresh.reservedUnits).toBe(2);
  });

  it('expires an unpaid reservation and returns its units without waiting', async () => {
    const reservation = await reserveAs(ctx.app, token, offer.id, 2);

    clock.advance(TTL_MS + 1);
    const offers = await ctx.app.inject({ url: '/api/offers' });
    expect(offers.statusCode).toBe(200);
    expect(offers.json().offers[0].availableUnits).toBe(5);

    const row = await db.reservation.findUniqueOrThrow({ where: { id: reservation.id } });
    expect(row.status).toBe('EXPIRED');
    const fresh = await db.offer.findUniqueOrThrow({ where: { id: offer.id } });
    expect(fresh.reservedUnits).toBe(0);
    expect(fresh.soldUnits).toBe(0);
    expect(await ctx.reservationService.expireDue()).toBe(0); // idempotent
  });

  it('expireDue releases due holds directly and is idempotent', async () => {
    const reservation = await reserveAs(ctx.app, token, offer.id, 2);

    clock.advance(TTL_MS + 1);
    expect(await ctx.reservationService.expireDue()).toBe(1);

    const row = await db.reservation.findUniqueOrThrow({ where: { id: reservation.id } });
    expect(row.status).toBe('EXPIRED');
    const fresh = await db.offer.findUniqueOrThrow({ where: { id: offer.id } });
    expect(fresh.reservedUnits).toBe(0);

    expect(await ctx.reservationService.expireDue()).toBe(0);
  });

  it('cannot extend a reservation', async () => {
    const reservation = await reserveAs(ctx.app, token, offer.id, 1);
    const url = `/api/reservations/${reservation.id}`;

    const first = await ctx.app.inject({ url, cookies: { dv_session: token } });
    const second = await ctx.app.inject({ url, cookies: { dv_session: token } });
    expect(second.json().reservation.expiresAt).toBe(
      first.json().reservation.expiresAt,
    );

    const patch = await ctx.app.inject({
      method: 'PATCH',
      url,
      cookies: { dv_session: token },
    });
    expect(patch.statusCode).toBe(404);
  });
});

describe('Expiry sweeper', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('calls expireDue on the interval and logs failures without stopping', async () => {
    vi.useFakeTimers();
    const expireDue = vi
      .fn<() => Promise<number>>()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue(0);
    const logger = { error: vi.fn() };
    const handle = startExpirySweeper({
      service: { expireDue } as unknown as ReservationService,
      intervalMs: 1000,
      logger: logger as unknown as FastifyBaseLogger,
    });

    try {
      await vi.advanceTimersByTimeAsync(1000);
      expect(expireDue).toHaveBeenCalledTimes(1);
      expect(logger.error).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(1000);
      expect(expireDue).toHaveBeenCalledTimes(2);
      expect(logger.error).toHaveBeenCalledTimes(1);
    } finally {
      clearInterval(handle);
    }
  });
});
