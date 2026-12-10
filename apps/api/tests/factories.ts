import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Offer, Player, PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const DEFAULT_PLAYER_PASSWORD = 'password123';
const DEFAULT_SESSION_TTL_DAYS = 7;
const BCRYPT_COST = 4;

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function createPlayer(
  db: PrismaClient,
  input: { username?: string; password?: string } = {},
): Promise<{ player: Player; password: string }> {
  const username = input.username ?? `player-${randomUUID()}`;
  const password = input.password ?? DEFAULT_PLAYER_PASSWORD;
  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);

  const player = await db.player.create({ data: { username, passwordHash } });

  return { player, password };
}

export async function createSession(
  db: PrismaClient,
  playerId: string,
  input: { now?: Date; ttlDays?: number } = {},
): Promise<{ token: string; expiresAt: Date }> {
  const now = input.now ?? new Date();
  const ttlDays = input.ttlDays ?? DEFAULT_SESSION_TTL_DAYS;
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000);

  await db.session.create({
    data: { tokenHash: hashSessionToken(token), playerId, expiresAt },
  });

  return { token, expiresAt };
}

export async function createOffer(
  db: PrismaClient,
  overrides: Partial<Offer> & { gameId?: string } = {},
): Promise<Offer> {
  const slug = overrides.slug ?? `offer-${randomUUID()}`;

  let gameId = overrides.gameId;
  if (!gameId) {
    const game = await db.game.create({
      data: { slug: `game-${randomUUID()}`, name: `Game ${slug}` },
    });
    gameId = game.id;
  }

  return db.offer.create({
    data: {
      name: `Offer ${slug}`,
      category: 'SKIN',
      priceCents: 1000,
      opensAt: new Date(Date.now() - 60_000),
      stockUnits: 50,
      ...overrides,
      slug,
      gameId,
    },
  });
}

export async function createPlayerWithSession(
  db: PrismaClient,
  username: string,
): Promise<{ player: Player; token: string }> {
  const { player } = await createPlayer(db, { username });
  const { token } = await createSession(db, player.id);

  return { player, token };
}
