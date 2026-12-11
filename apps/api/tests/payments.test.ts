import type { Offer } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, resetDb } from './db';
import { createOffer, createPlayerWithSession } from './factories';
import { FakeClock } from './fake-clock';
import {
  createTestContext,
  reserveAs,
  startPayment,
  tokenFromPayUrl,
} from './helpers';
import type { TestContext } from './helpers';

const T0 = new Date('2026-12-10T12:00:00Z');
const MINUTE = 60_000;
const TTL_MS = 5 * MINUTE;

describe('Payments', () => {
  let ctx: TestContext;
  let clock: FakeClock;
  let token: string;
  let offer: Offer;

  beforeEach(async () => {
    await resetDb();
    clock = new FakeClock(T0);
    ctx = await createTestContext({ clock, ttlMinutes: 5 });
    ({ token } = await createPlayerWithSession(db, `pay-${randomUUID()}`));
    offer = await createOffer(db, {
      stockUnits: 5,
      priceCents: 1000,
      opensAt: new Date(T0.getTime() - MINUTE),
    });
  });

  it('starts a payment for the reservation owner', async () => {
    const reservation = await reserveAs(ctx.app, token, offer.id, 2);

    const res = await ctx.app.inject({
      method: 'POST',
      url: `/api/reservations/${reservation.id}/payment`,
      cookies: { dv_session: token },
    });

    expect(res.statusCode).toBe(201);
    expect(res.json().payment.amountCents).toBe(2000);
    expect(res.json().payment.currency).toBe('USD');
    expect(res.json().payment.status).toBe('PENDING');
    expect(res.json().payment.payUrl).toContain(
      `/pay/${res.json().payment.id}?token=`,
    );

    const publicRes = await ctx.app.inject({
      url: `/api/public/payments/${res.json().payment.id}?token=${tokenFromPayUrl(
        res.json().payment.payUrl,
      )}`,
    });
    expect(publicRes.statusCode).toBe(200);
    expect(publicRes.json().payment.offerName).toBe(offer.name);
    expect(publicRes.json().payment.quantity).toBe(2);
    expect(publicRes.json().payment.amountCents).toBe(2000);
    expect(publicRes.json().payment.reservationExpiresAt).toBe(
      reservation.expiresAt,
    );
  });

  it('starts a payment when the request has an empty JSON body', async () => {
    const reservation = await reserveAs(ctx.app, token, offer.id, 1);

    const res = await ctx.app.inject({
      method: 'POST',
      url: `/api/reservations/${reservation.id}/payment`,
      cookies: { dv_session: token },
      headers: { 'content-type': 'application/json' },
    });

    expect(res.statusCode).toBe(201);
    expect(res.json().payment.status).toBe('PENDING');
  });

  it('concurrent payment starts reuse one payment instead of erroring', async () => {
    const reservation = await reserveAs(ctx.app, token, offer.id, 1);

    const responses = await Promise.all(
      Array.from({ length: 20 }, () =>
        ctx.app.inject({
          method: 'POST',
          url: `/api/reservations/${reservation.id}/payment`,
          cookies: { dv_session: token },
        }),
      ),
    );

    for (const res of responses) {
      expect(res.statusCode).toBe(201);
    }
    const ids = new Set(responses.map((res) => res.json().payment.id));
    expect(ids.size).toBe(1);
    expect(await db.payment.count()).toBe(1);
  });

  it('reuses the pending payment for a reservation', async () => {
    const reservation = await reserveAs(ctx.app, token, offer.id, 1);

    const first = await startPayment(ctx.app, token, reservation.id);
    const second = await startPayment(ctx.app, token, reservation.id);

    expect(second.id).toBe(first.id);
    expect(second.payUrl).toBe(first.payUrl);
    expect(await db.payment.count()).toBe(1);
  });

  it('rejects payment start for another player or an expired reservation', async () => {
    const reservation = await reserveAs(ctx.app, token, offer.id, 1);
    const { token: otherToken } = await createPlayerWithSession(
      db,
      `pay-other-${randomUUID()}`,
    );

    const other = await ctx.app.inject({
      method: 'POST',
      url: `/api/reservations/${reservation.id}/payment`,
      cookies: { dv_session: otherToken },
    });
    expect(other.statusCode).toBe(404);
    expect(other.json().error.code).toBe('RESERVATION_NOT_FOUND');

    clock.advance(TTL_MS + 1);
    const expired = await ctx.app.inject({
      method: 'POST',
      url: `/api/reservations/${reservation.id}/payment`,
      cookies: { dv_session: token },
    });
    expect(expired.statusCode).toBe(409);
    expect(expired.json().error.code).toBe('RESERVATION_EXPIRED');
    expect(await db.payment.count()).toBe(0);
  });

  it('rejects a reservation that already has a non-pending payment', async () => {
    const reservation = await reserveAs(ctx.app, token, offer.id, 1);
    const payment = await startPayment(ctx.app, token, reservation.id);
    await db.payment.update({
      where: { id: payment.id },
      data: { status: 'FAILED' },
    });

    const res = await ctx.app.inject({
      method: 'POST',
      url: `/api/reservations/${reservation.id}/payment`,
      cookies: { dv_session: token },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('PAYMENT_NOT_PENDING');
  });

  it('returns 404 for a public payment with a wrong or missing token', async () => {
    const reservation = await reserveAs(ctx.app, token, offer.id, 1);
    const payment = await startPayment(ctx.app, token, reservation.id);

    for (const query of ['?token=wrong', '']) {
      const res = await ctx.app.inject({
        url: `/api/public/payments/${payment.id}${query}`,
      });
      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe('PAYMENT_NOT_FOUND');
    }
  });

  it('returns payment status only to its owner', async () => {
    const reservation = await reserveAs(ctx.app, token, offer.id, 1);
    const payment = await startPayment(ctx.app, token, reservation.id);
    const { token: otherToken } = await createPlayerWithSession(
      db,
      `pay-status-${randomUUID()}`,
    );

    const mine = await ctx.app.inject({
      url: `/api/payments/${payment.id}/status`,
      cookies: { dv_session: token },
    });
    expect(mine.statusCode).toBe(200);
    expect(mine.json().payment).toEqual({
      id: payment.id,
      status: 'PENDING',
      orderId: null,
    });

    const other = await ctx.app.inject({
      url: `/api/payments/${payment.id}/status`,
      cookies: { dv_session: otherToken },
    });
    expect(other.statusCode).toBe(404);
    expect(other.json().error.code).toBe('PAYMENT_NOT_FOUND');
  });
});
