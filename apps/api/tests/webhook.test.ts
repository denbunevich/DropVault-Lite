import type { Offer } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, resetDb } from './db';
import { createOffer, createPlayerWithSession } from './factories';
import { FakeClock } from './fake-clock';
import {
  createTestContext,
  postWebhook,
  reserveAs,
  startPayment,
} from './helpers';
import type { TestContext } from './helpers';

const T0 = new Date('2026-12-10T12:00:00Z');
const MINUTE = 60_000;

describe('Payment webhook', () => {
  let ctx: TestContext;
  let clock: FakeClock;
  let token: string;
  let playerId: string;
  let offer: Offer;

  beforeEach(async () => {
    await resetDb();
    clock = new FakeClock(T0);
    ctx = await createTestContext({ clock, ttlMinutes: 5 });
    ({ token, player: { id: playerId } } = await createPlayerWithSession(
      db,
      `wh-${randomUUID()}`,
    ));
    offer = await createOffer(db, {
      stockUnits: 2,
      priceCents: 1000,
      opensAt: new Date(T0.getTime() - MINUTE),
    });
  });

  it('a succeeded webhook confirms exactly one order', async () => {
    const reservation = await reserveAs(ctx.app, token, offer.id, 2);
    const payment = await startPayment(ctx.app, token, reservation.id);

    const res = await postWebhook(ctx.app, {
      eventId: 'evt-1',
      paymentId: payment.id,
      type: 'payment.succeeded',
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ received: true, outcome: 'CONFIRMED' });
    expect(await db.order.count({ where: { reservationId: reservation.id } })).toBe(1);
    expect(await db.order.findFirstOrThrow()).toMatchObject({
      reservationId: reservation.id,
      playerId,
      offerId: offer.id,
      quantity: 2,
      amountCents: 2000,
      currency: 'USD',
      status: 'CONFIRMED',
    });

    const fresh = await db.offer.findUniqueOrThrow({ where: { id: offer.id } });
    expect(fresh.soldUnits).toBe(2);
    expect(fresh.reservedUnits).toBe(0);

    const freshReservation = await db.reservation.findUniqueOrThrow({
      where: { id: reservation.id },
    });
    expect(freshReservation.status).toBe('CONFIRMED');
    expect(freshReservation.confirmedAt).not.toBeNull();

    const freshPayment = await db.payment.findUniqueOrThrow({
      where: { id: payment.id },
    });
    expect(freshPayment.status).toBe('SUCCEEDED');
  });

  it('a duplicate succeeded webhook creates exactly one order', async () => {
    const reservation = await reserveAs(ctx.app, token, offer.id, 1);
    const payment = await startPayment(ctx.app, token, reservation.id);

    const first = await postWebhook(ctx.app, {
      eventId: 'evt-1',
      paymentId: payment.id,
      type: 'payment.succeeded',
    });
    expect(first.json().outcome).toBe('CONFIRMED');

    const duplicate = await postWebhook(ctx.app, {
      eventId: 'evt-1',
      paymentId: payment.id,
      type: 'payment.succeeded',
    });
    expect(duplicate.statusCode).toBe(200);
    expect(duplicate.json().outcome).toBe('DUPLICATE');
    expect(await db.order.count()).toBe(1);
    expect(await db.paymentEvent.count()).toBe(1);

    const alreadyConfirmed = await postWebhook(ctx.app, {
      eventId: 'evt-2',
      paymentId: payment.id,
      type: 'payment.succeeded',
    });
    expect(alreadyConfirmed.statusCode).toBe(200);
    expect(alreadyConfirmed.json().outcome).toBe('ALREADY_CONFIRMED');
    expect(await db.order.count()).toBe(1);

    const fresh = await db.offer.findUniqueOrThrow({ where: { id: offer.id } });
    expect(fresh.soldUnits).toBe(1);
    expect(fresh.reservedUnits).toBe(0);
  });

  it('a late succeeded webhook does not take units from a resale', async () => {
    const { token: otherToken } = await createPlayerWithSession(
      db,
      `wh-other-${randomUUID()}`,
    );

    const first = await reserveAs(ctx.app, token, offer.id, 2);
    const firstPayment = await startPayment(ctx.app, token, first.id);

    clock.advance(5 * 60_000 + 1);
    await ctx.reservationService.expireDue();

    const second = await reserveAs(ctx.app, otherToken, offer.id, 2);

    const res = await postWebhook(ctx.app, {
      eventId: 'evt-late',
      paymentId: firstPayment.id,
      type: 'payment.succeeded',
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().outcome).toBe('LATE_SUCCEEDED');
    expect(await db.order.count({ where: { reservationId: first.id } })).toBe(0);
    expect(
      (await db.reservation.findUniqueOrThrow({ where: { id: second.id } })).status,
    ).toBe('ACTIVE');
    expect(
      (await db.reservation.findUniqueOrThrow({ where: { id: first.id } })).status,
    ).toBe('EXPIRED');
    expect(
      (await db.payment.findUniqueOrThrow({ where: { id: firstPayment.id } })).status,
    ).toBe('LATE_SUCCEEDED');

    const fresh = await db.offer.findUniqueOrThrow({ where: { id: offer.id } });
    expect(fresh.soldUnits).toBe(0);
    expect(fresh.reservedUnits).toBe(2);
  });

  it('a failed webhook releases the reservation immediately', async () => {
    const reservation = await reserveAs(ctx.app, token, offer.id, 1);
    const payment = await startPayment(ctx.app, token, reservation.id);

    const res = await postWebhook(ctx.app, {
      eventId: 'evt-fail-1',
      paymentId: payment.id,
      type: 'payment.failed',
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ received: true, outcome: 'FAILED' });
    expect(
      (await db.reservation.findUniqueOrThrow({ where: { id: reservation.id } }))
        .status,
    ).toBe('EXPIRED');
    expect(
      (await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).status,
    ).toBe('FAILED');
    expect(await db.order.count()).toBe(0);

    const fresh = await db.offer.findUniqueOrThrow({ where: { id: offer.id } });
    expect(fresh.reservedUnits).toBe(0);
    expect(fresh.soldUnits).toBe(0);
  });

  it('parallel duplicate webhooks with the same event id create exactly one order', async () => {
    const reservation = await reserveAs(ctx.app, token, offer.id, 1);
    const payment = await startPayment(ctx.app, token, reservation.id);

    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        postWebhook(ctx.app, {
          eventId: 'evt-parallel',
          paymentId: payment.id,
          type: 'payment.succeeded',
        }),
      ),
    );

    for (const res of responses) {
      expect(res.statusCode).toBe(200);
    }
    const outcomes = responses.map((res) => res.json().outcome);
    expect(outcomes.filter((outcome) => outcome === 'CONFIRMED')).toHaveLength(1);
    expect(outcomes.filter((outcome) => outcome === 'DUPLICATE')).toHaveLength(4);
    expect(await db.order.count()).toBe(1);
  });

  it('parallel webhooks with different event ids create exactly one order', async () => {
    const reservation = await reserveAs(ctx.app, token, offer.id, 1);
    const payment = await startPayment(ctx.app, token, reservation.id);

    const responses = await Promise.all(
      Array.from({ length: 5 }, (_unused, index) =>
        postWebhook(ctx.app, {
          eventId: `evt-parallel-${index}`,
          paymentId: payment.id,
          type: 'payment.succeeded',
        }),
      ),
    );

    for (const res of responses) {
      expect(res.statusCode).toBe(200);
    }
    const outcomes = responses.map((res) => res.json().outcome);
    expect(outcomes.filter((outcome) => outcome === 'CONFIRMED')).toHaveLength(1);
    expect(
      outcomes.filter((outcome) => outcome === 'ALREADY_CONFIRMED'),
    ).toHaveLength(4);
    expect(await db.order.count()).toBe(1);

    const fresh = await db.offer.findUniqueOrThrow({ where: { id: offer.id } });
    expect(fresh.soldUnits).toBe(1);
    expect(fresh.reservedUnits).toBe(0);
  });

  it('rejects an invalid webhook body', async () => {
    const reservation = await reserveAs(ctx.app, token, offer.id, 1);
    const payment = await startPayment(ctx.app, token, reservation.id);

    const res = await ctx.app.inject({
      method: 'POST',
      url: '/webhooks/payments',
      payload: { eventId: 'evt-bad', paymentId: payment.id, type: 'nope' },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('INVALID_WEBHOOK');
    expect(await db.order.count()).toBe(0);
    expect(await db.paymentEvent.count()).toBe(0);
    expect(
      (await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).status,
    ).toBe('PENDING');
  });

  it('returns 404 for an unknown payment', async () => {
    const res = await postWebhook(ctx.app, {
      eventId: 'evt-unknown',
      paymentId: randomUUID(),
      type: 'payment.succeeded',
    });

    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('PAYMENT_NOT_FOUND');
    expect(await db.paymentEvent.count()).toBe(0);
    expect(await db.order.count()).toBe(0);
  });
});
