import bcrypt from 'bcryptjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, resetDb } from './db';
import {
  createOffer,
  createPlayer,
  createPlayerWithSession,
  createSession,
  hashSessionToken,
} from './factories';

beforeEach(async () => { await resetDb(); });

describe('createPlayer', () => {
  it('returns the password that matches the stored bcrypt hash at cost 4', async () => {
    const { player, password } = await createPlayer(db, {
      username: 'alice',
      password: 'factory-secret',
    });

    expect(password).toBe('factory-secret');
    expect(await bcrypt.compare(password, player.passwordHash)).toBe(true);
    expect(player.passwordHash).toMatch(/^\$2[aby]\$04\$/);
  });

  it('generates a distinct username per call when none is supplied', async () => {
    const first = await createPlayer(db);
    const second = await createPlayer(db);

    expect(first.player.username).not.toBe(second.player.username);
  });
});

describe('createSession', () => {
  it('stores the SHA-256 hash of a 43-char base64url token with the expected expiry', async () => {
    const { player } = await createPlayer(db, { username: 'session-owner' });
    const now = new Date('2026-12-10T12:00:00.000Z');

    const { token, expiresAt } = await createSession(db, player.id, { now, ttlDays: 3 });

    expect(expiresAt.toISOString()).toBe('2026-12-13T12:00:00.000Z');
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(token).toHaveLength(43);

    const stored = await db.session.findUniqueOrThrow({
      where: { tokenHash: hashSessionToken(token) },
    });
    expect(stored.playerId).toBe(player.id);
    expect(stored.expiresAt.toISOString()).toBe(expiresAt.toISOString());
  });
});

describe('createOffer', () => {
  it('applies the documented defaults', async () => {
    const offer = await createOffer(db);

    expect(offer.stockUnits).toBe(50);
    expect(offer.priceCents).toBe(1000);
    expect(offer.category).toBe('SKIN');
    expect(offer.reservedUnits).toBe(0);
    expect(offer.soldUnits).toBe(0);
    expect(offer.opensAt.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('creates a distinct slug and game for each call', async () => {
    const first = await createOffer(db);
    const second = await createOffer(db);

    expect(first.slug).not.toBe(second.slug);
    expect(first.gameId).not.toBe(second.gameId);
    expect(await db.game.count()).toBe(2);
  });

  it('reuses an existing game when gameId is supplied', async () => {
    const game = await db.game.create({
      data: { slug: 'existing-game', name: 'Existing Game' },
    });
    const gamesBefore = await db.game.count();

    const first = await createOffer(db, { gameId: game.id });
    const second = await createOffer(db, { gameId: game.id });

    expect(first.gameId).toBe(game.id);
    expect(second.gameId).toBe(game.id);
    expect(await db.game.count()).toBe(gamesBefore);
  });

  it('applies explicit overrides', async () => {
    const offer = await createOffer(db, { stockUnits: 3, priceCents: 250 });

    expect(offer.stockUnits).toBe(3);
    expect(offer.priceCents).toBe(250);
  });
});

describe('createPlayerWithSession', () => {
  it('returns a player and a token whose hash belongs to that player', async () => {
    const { player, token } = await createPlayerWithSession(db, 'bob');

    expect(player.username).toBe('bob');

    const stored = await db.session.findUniqueOrThrow({
      where: { tokenHash: hashSessionToken(token) },
    });
    expect(stored.playerId).toBe(player.id);
  });
});
