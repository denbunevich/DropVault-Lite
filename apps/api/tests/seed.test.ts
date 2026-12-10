import { beforeEach, expect, it } from 'vitest';
import { seedDatabase } from '../prisma/seed';
import { db, resetDb } from './db';

beforeEach(async () => { await resetDb(); });

it('seeds 40 offers across 2 games and 2 players, idempotently', async () => {
  const now = new Date('2026-12-10T12:00:00.000Z');
  await seedDatabase(db, now);
  await seedDatabase(db, now);
  expect(await db.game.count()).toBe(2);
  expect(await db.offer.count()).toBe(40);
  expect(await db.player.count()).toBe(2);
  const openingSoon = await db.offer.findFirst({
    where: { opensAt: { gt: now, lte: new Date(now.getTime() + 10 * 60_000) } },
  });
  expect(openingSoon).not.toBeNull();
  expect(await db.offer.count({ where: { opensAt: { lte: now } } })).toBeGreaterThan(0);
});
