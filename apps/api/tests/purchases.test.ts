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

describe('Purchases', () => {
  let ctx: TestContext;
  let aliceToken: string;
  let alicePlayerId: string;
  let bobToken: string;
  let gameName: string;
  let offer: Offer;

  async function buy(
    token: string,
    playerOfferId: string,
    eventId: string,
    quantity = 1,
  ): Promise<{ reservationId: string; paymentId: string }> {
    const reservation = await reserveAs(ctx.app, token, playerOfferId, quantity);
    const payment = await startPayment(ctx.app, token, reservation.id);
    const res = await postWebhook(ctx.app, {
      eventId,
      paymentId: payment.id,
      type: 'payment.succeeded',
    });
    expect(res.json().outcome).toBe('CONFIRMED');

    return { reservationId: reservation.id, paymentId: payment.id };
  }

  beforeEach(async () => {
    await resetDb();
    const clock = new FakeClock(T0);
    ctx = await createTestContext({ clock, ttlMinutes: 5 });

    const alice = await createPlayerWithSession(db, `alice-${randomUUID()}`);
    aliceToken = alice.token;
    alicePlayerId = alice.player.id;

    const bob = await createPlayerWithSession(db, `bob-${randomUUID()}`);
    bobToken = bob.token;

    gameName = 'Galaxy Quest';
    const game = await db.game.create({
      data: { slug: `game-${randomUUID()}`, name: gameName },
    });
    offer = await createOffer(db, {
      gameId: game.id,
      name: 'Alpha Blade',
      stockUnits: 10,
      priceCents: 1000,
      opensAt: new Date(T0.getTime() - MINUTE),
    });
  });

  it("lists only the caller's purchases, newest first", async () => {
    await buy(aliceToken, offer.id, 'evt-a1');
    await buy(bobToken, offer.id, 'evt-b1');
    await buy(aliceToken, offer.id, 'evt-a2');

    // Pin timestamps so newest-first ordering never depends on insert timing.
    const aliceOrders = await db.order.findMany({
      where: { playerId: alicePlayerId },
      orderBy: { createdAt: 'asc' },
    });
    expect(aliceOrders).toHaveLength(2);
    const [older, newer] = aliceOrders;
    await db.order.update({
      where: { id: older!.id },
      data: { createdAt: new Date('2026-12-10T11:00:00.000Z') },
    });
    await db.order.update({
      where: { id: newer!.id },
      data: { createdAt: new Date('2026-12-10T12:00:00.000Z') },
    });

    const mine = await ctx.app.inject({
      url: '/api/purchases',
      cookies: { dv_session: aliceToken },
    });
    expect(mine.statusCode).toBe(200);
    expect(mine.json().orders).toHaveLength(2);
    expect(mine.json().orders[0]).toMatchObject({
      id: newer!.id,
      quantity: 1,
      amountCents: 1000,
      currency: 'USD',
      status: 'CONFIRMED',
      createdAt: '2026-12-10T12:00:00.000Z',
      offer: { id: offer.id, name: offer.name, gameName },
    });
    expect(mine.json().orders[1]).toMatchObject({
      id: older!.id,
      createdAt: '2026-12-10T11:00:00.000Z',
    });

    const bobs = await ctx.app.inject({
      url: '/api/purchases',
      cookies: { dv_session: bobToken },
    });
    expect(bobs.statusCode).toBe(200);
    expect(bobs.json().orders).toHaveLength(1);
    expect(bobs.json().orders[0].id).not.toBe(newer!.id);
    expect(bobs.json().orders[0].id).not.toBe(older!.id);
  });

  it("returns 404 for another player's reservation, payment and purchase data", async () => {
    const alicePurchase = await buy(aliceToken, offer.id, 'evt-a1');
    const bobPurchase = await buy(bobToken, offer.id, 'evt-b1');

    const bobOrder = await db.order.findFirstOrThrow({
      where: { reservationId: bobPurchase.reservationId },
    });

    const otherReservation = await ctx.app.inject({
      url: `/api/reservations/${bobPurchase.reservationId}`,
      cookies: { dv_session: aliceToken },
    });
    expect(otherReservation.statusCode).toBe(404);
    expect(otherReservation.json().error.code).toBe('RESERVATION_NOT_FOUND');

    const otherPayment = await ctx.app.inject({
      url: `/api/payments/${bobPurchase.paymentId}/status`,
      cookies: { dv_session: aliceToken },
    });
    expect(otherPayment.statusCode).toBe(404);
    expect(otherPayment.json().error.code).toBe('PAYMENT_NOT_FOUND');

    const myPurchases = await ctx.app.inject({
      url: '/api/purchases',
      cookies: { dv_session: aliceToken },
    });
    expect(myPurchases.statusCode).toBe(200);
    expect(myPurchases.json().orders.map((order: { id: string }) => order.id)).not.toContain(
      bobOrder.id,
    );
    expect(myPurchases.json().orders).toHaveLength(1);

    // The owner still sees their own data through the same routes.
    const ownReservation = await ctx.app.inject({
      url: `/api/reservations/${alicePurchase.reservationId}`,
      cookies: { dv_session: aliceToken },
    });
    expect(ownReservation.statusCode).toBe(200);

    const ownPayment = await ctx.app.inject({
      url: `/api/payments/${alicePurchase.paymentId}/status`,
      cookies: { dv_session: aliceToken },
    });
    expect(ownPayment.statusCode).toBe(200);
    expect(ownPayment.json().payment.status).toBe('SUCCEEDED');
    expect(ownPayment.json().payment.orderId).not.toBeNull();
  });

  it('requires authentication to list purchases', async () => {
    const res = await ctx.app.inject({ url: '/api/purchases' });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('UNAUTHENTICATED');
  });
});
