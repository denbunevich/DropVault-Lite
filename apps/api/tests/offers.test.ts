import type { Offer } from '@prisma/client';
import type { OfferDto } from '@dropvault/shared';
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { db, resetDb } from './db';
import { createOffer } from './factories';

const NOW = new Date('2026-12-10T12:00:00.000Z');
const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

describe('Offers', () => {
  let app: Awaited<ReturnType<typeof buildApp>>;
  let gameAId: string;
  let gameBId: string;
  let alphaBlade: Offer;
  let betaBox: Offer;

  beforeEach(async () => {
    await resetDb();
    app = await buildApp({ db, clock: { now: () => new Date(NOW) } });

    const gameA = await db.game.create({
      data: { slug: 'game-a', name: 'Game A' },
    });
    const gameB = await db.game.create({
      data: { slug: 'game-b', name: 'Game B' },
    });
    gameAId = gameA.id;
    gameBId = gameB.id;

    alphaBlade = await createOffer(db, {
      gameId: gameAId,
      name: 'Alpha Blade',
      category: 'SKIN',
      opensAt: new Date(NOW.getTime() - HOUR),
      stockUnits: 50,
    });
    await createOffer(db, {
      gameId: gameBId,
      name: 'Beta Box',
      category: 'BUNDLE',
      opensAt: new Date(NOW.getTime() + 2 * HOUR),
      stockUnits: 50,
    });
    // Matches search/game/category/live filters below, but opens before the
    // requested range, so only the date range can exclude it.
    await createOffer(db, {
      gameId: gameAId,
      name: 'Alpha Relic',
      category: 'SKIN',
      opensAt: new Date(NOW.getTime() - 7 * DAY),
      stockUnits: 50,
    });

    // Referenced by the single-offer test.
    betaBox = await db.offer.findFirstOrThrow({ where: { name: 'Beta Box' } });
  });

  it('lists all offers sorted by opensAt with available units', async () => {
    const all = await app.inject({ url: '/api/offers' });
    expect(all.statusCode).toBe(200);
    expect(all.json().offers).toHaveLength(3);
    expect(all.json().offers[0].availableUnits).toBe(50);
    expect(all.json().offers.map((o: OfferDto) => o.name)).toEqual([
      'Alpha Relic',
      'Alpha Blade',
      'Beta Box',
    ]);
    expect(all.json().offers[1].isLive).toBe(true);
    expect(all.json().offers[2].isLive).toBe(false);
  });

  it('filters by search, game, category, opening range and live state', async () => {
    const from = new Date(NOW.getTime() - DAY);
    const to = new Date(NOW.getTime() + DAY);

    const filtered = await app.inject({
      url: `/api/offers?search=alpha&gameId=${gameAId}&category=SKIN` +
        `&opensFrom=${from.toISOString()}&opensTo=${to.toISOString()}&liveOnly=true`,
    });
    expect(filtered.statusCode).toBe(200);
    expect(filtered.json().offers.map((o: OfferDto) => o.name)).toEqual(['Alpha Blade']);
    expect(filtered.json().offers[0].isLive).toBe(true);
  });

  it('returns 400 INVALID_QUERY for an invalid category', async () => {
    const invalid = await app.inject({ url: '/api/offers?category=NOT_A_CATEGORY' });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json().error.code).toBe('INVALID_QUERY');
  });

  it('returns 400 INVALID_QUERY for malformed uuid, date and boolean filters', async () => {
    const badGameId = await app.inject({ url: '/api/offers?gameId=not-a-uuid' });
    expect(badGameId.statusCode).toBe(400);
    expect(badGameId.json().error.code).toBe('INVALID_QUERY');

    const badDate = await app.inject({ url: '/api/offers?opensFrom=not-a-date' });
    expect(badDate.statusCode).toBe(400);
    expect(badDate.json().error.code).toBe('INVALID_QUERY');

    // Only ISO dates are accepted: locale formats would depend on server TZ.
    const localeDate = await app.inject({ url: '/api/offers?opensFrom=12/10/2026' });
    expect(localeDate.statusCode).toBe(400);
    expect(localeDate.json().error.code).toBe('INVALID_QUERY');

    // Feb 31 does not exist; JS Date would silently roll it over to Mar 3.
    const impossibleDate = await app.inject({ url: '/api/offers?opensFrom=2026-02-31' });
    expect(impossibleDate.statusCode).toBe(400);
    expect(impossibleDate.json().error.code).toBe('INVALID_QUERY');

    const badBoolean = await app.inject({ url: '/api/offers?liveOnly=yes' });
    expect(badBoolean.statusCode).toBe(400);
    expect(badBoolean.json().error.code).toBe('INVALID_QUERY');

    const badOfferId = await app.inject({ url: '/api/offers/not-a-uuid' });
    expect(badOfferId.statusCode).toBe(400);
    expect(badOfferId.json().error.code).toBe('INVALID_QUERY');
  });

  it('accepts date-only bounds as UTC midnight', async () => {
    const res = await app.inject({
      url: '/api/offers?search=alpha&liveOnly=true&opensFrom=2026-12-09&opensTo=2026-12-11',
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().offers.map((o: OfferDto) => o.name)).toEqual(['Alpha Blade']);
  });

  it('keeps an earlier opensTo bound when liveOnly is also set', async () => {
    const opensTo = new Date(NOW.getTime() - DAY);
    const res = await app.inject({
      url: `/api/offers?search=alpha&liveOnly=true&opensTo=${opensTo.toISOString()}`,
    });
    expect(res.statusCode).toBe(200);
    // Alpha Relic opened a week ago; Alpha Blade opened after opensTo.
    expect(res.json().offers.map((o: OfferDto) => o.name)).toEqual(['Alpha Relic']);
  });

  it('reports stock minus reserved and sold as available units', async () => {
    await db.offer.update({
      where: { id: alphaBlade.id },
      data: { reservedUnits: 5, soldUnits: 3 },
    });
    const one = await app.inject({ url: `/api/offers/${alphaBlade.id}` });
    expect(one.json().offer.availableUnits).toBe(42);
  });

  it('returns one offer by id and 404 OFFER_NOT_FOUND for a missing offer', async () => {
    const one = await app.inject({ url: `/api/offers/${alphaBlade.id}` });
    expect(one.statusCode).toBe(200);
    expect(one.json().offer.id).toBe(alphaBlade.id);
    expect(one.json().offer.name).toBe('Alpha Blade');
    expect(one.json().offer.game.id).toBe(gameAId);
    expect(one.json().offer.isLive).toBe(true);

    const missing = await app.inject({ url: `/api/offers/${randomUUID()}` });
    expect(missing.statusCode).toBe(404);
    expect(missing.json().error.code).toBe('OFFER_NOT_FOUND');

    // betaBox is the future offer; isLive must be false at the fixed clock.
    const future = await app.inject({ url: `/api/offers/${betaBox.id}` });
    expect(future.json().offer.isLive).toBe(false);
  });

  it('lists games', async () => {
    const games = await app.inject({ url: '/api/games' });
    expect(games.statusCode).toBe(200);
    expect(games.json().games.map((g: { name: string }) => g.name)).toEqual([
      'Game A',
      'Game B',
    ]);
    expect(games.json().games[0]).toMatchObject({ id: gameAId, slug: 'game-a' });
  });
});
