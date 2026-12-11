import type { FastifyInstance } from 'fastify';
import type { ReservationDto } from '@dropvault/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { db, resetDb } from './db';
import { createOffer, createPlayerWithSession } from './factories';
import { FakeClock } from './fake-clock';

const NOW = new Date('2026-12-10T12:00:00.000Z');
const MINUTE = 60_000;

function reserve(
  app: FastifyInstance,
  token: string,
  offerId: string,
  quantity: number,
) {
  return app.inject({
    method: 'POST',
    url: '/api/reservations',
    payload: { offerId, quantity },
    cookies: { dv_session: token },
  });
}

describe('Reservations', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    await resetDb();
    app = await buildApp({ db, clock: new FakeClock(NOW) });
  });

  it('200 parallel reservations on 20 units produce exactly 20 successes', async () => {
    const offer = await createOffer(db, {
      stockUnits: 20,
      opensAt: new Date(NOW.getTime() - MINUTE),
    });
    const players = await Promise.all(
      Array.from({ length: 200 }, (_, i) => createPlayerWithSession(db, `racer-${i}`)),
    );
    const responses = await Promise.all(
      players.map(({ token }) => reserve(app, token, offer.id, 1)),
    );

    expect(responses.filter((r) => r.statusCode === 201)).toHaveLength(20);
    expect(responses.filter((r) => r.statusCode === 409)).toHaveLength(180);
    expect(responses.find((r) => r.statusCode === 409)?.json().error.code).toBe(
      'NOT_ENOUGH_STOCK',
    );

    const fresh = await db.offer.findUniqueOrThrow({ where: { id: offer.id } });
    expect(fresh.reservedUnits).toBe(20);
    expect(fresh.soldUnits).toBe(0);
    expect(fresh.reservedUnits + fresh.soldUnits).toBeLessThanOrEqual(fresh.stockUnits);
    expect(
      await db.reservation.count({ where: { offerId: offer.id, status: 'ACTIVE' } }),
    ).toBe(20);
  });

  it('multi-unit reservations are all-or-nothing', async () => {
    const offer = await createOffer(db, {
      stockUnits: 2,
      opensAt: new Date(NOW.getTime() - MINUTE),
    });
    const { token } = await createPlayerWithSession(db, 'multi');

    const res = await reserve(app, token, offer.id, 3);
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('NOT_ENOUGH_STOCK');

    const fresh = await db.offer.findUniqueOrThrow({ where: { id: offer.id } });
    expect(fresh.reservedUnits).toBe(0);
    expect(fresh.soldUnits).toBe(0);
    expect(await db.reservation.count({ where: { offerId: offer.id } })).toBe(0);
  });

  it('rejects reservation before open and quantities outside 1-3', async () => {
    const { token } = await createPlayerWithSession(db, 'validator');
    const future = await createOffer(db, {
      stockUnits: 5,
      opensAt: new Date(NOW.getTime() + MINUTE),
    });
    const open = await createOffer(db, {
      stockUnits: 5,
      opensAt: new Date(NOW.getTime() - MINUTE),
    });

    const notOpen = await reserve(app, token, future.id, 1);
    expect(notOpen.statusCode).toBe(409);
    expect(notOpen.json().error.code).toBe('OFFER_NOT_OPEN');

    for (const quantity of [0, 4, 1.5]) {
      const invalid = await reserve(app, token, open.id, quantity);
      expect(invalid.statusCode).toBe(400);
      expect(invalid.json().error.code).toBe('INVALID_QUANTITY');
    }

    const futureFresh = await db.offer.findUniqueOrThrow({ where: { id: future.id } });
    const openFresh = await db.offer.findUniqueOrThrow({ where: { id: open.id } });
    expect(futureFresh.reservedUnits).toBe(0);
    expect(openFresh.reservedUnits).toBe(0);
    expect(await db.reservation.count()).toBe(0);
  });

  it('returns 404 OFFER_NOT_FOUND for an unknown offer', async () => {
    const { token } = await createPlayerWithSession(db, 'unknown-offer');
    const res = await reserve(
      app,
      token,
      '00000000-0000-4000-8000-000000000000',
      1,
    );
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('OFFER_NOT_FOUND');
  });

  it('returns a reservation to its owner and 404 to other players', async () => {
    const offer = await createOffer(db, {
      stockUnits: 5,
      opensAt: new Date(NOW.getTime() - MINUTE),
    });
    const owner = await createPlayerWithSession(db, 'owner');
    const other = await createPlayerWithSession(db, 'other');

    const created = await reserve(app, owner.token, offer.id, 2);
    expect(created.statusCode).toBe(201);
    const reservation: ReservationDto = created.json().reservation;
    expect(reservation.status).toBe('ACTIVE');
    expect(reservation.quantity).toBe(2);
    expect(reservation.offer.id).toBe(offer.id);
    expect(reservation.expiresAt).toBe(
      new Date(NOW.getTime() + 5 * MINUTE).toISOString(),
    );

    const mine = await app.inject({
      url: `/api/reservations/${reservation.id}`,
      cookies: { dv_session: owner.token },
    });
    expect(mine.statusCode).toBe(200);
    expect(mine.json().reservation.id).toBe(reservation.id);

    const theirs = await app.inject({
      url: `/api/reservations/${reservation.id}`,
      cookies: { dv_session: other.token },
    });
    expect(theirs.statusCode).toBe(404);
    expect(theirs.json().error.code).toBe('RESERVATION_NOT_FOUND');
  });

  it('requires authentication', async () => {
    const offer = await createOffer(db, { stockUnits: 5 });
    const res = await app.inject({
      method: 'POST',
      url: '/api/reservations',
      payload: { offerId: offer.id, quantity: 1 },
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('UNAUTHENTICATED');
  });
});
