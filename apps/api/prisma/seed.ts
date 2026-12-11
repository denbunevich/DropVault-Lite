import { pathToFileURL } from 'node:url';
import { PrismaClient, type OfferCategory } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { config } from '../src/core/config';

export interface SeedCounts {
  players: number;
  games: number;
  offers: number;
}

interface GameSeed {
  slug: string;
  name: string;
  offerPrefix: string;
}

interface OfferSeed {
  slug: string;
  name: string;
  gameSlug: string;
  category: OfferCategory;
  priceCents: number;
  stockUnits: number;
  opensAt: Date;
}

const GAMES: GameSeed[] = [
  { slug: 'nova-strike', name: 'Nova Strike', offerPrefix: 'nova' },
  { slug: 'arcane-realms', name: 'Arcane Realms', offerPrefix: 'arcane' },
];

const PLAYER_USERNAMES = ['player1', 'player2'] as const;
const PLAYER_PASSWORD = 'dropvault123';
const PLAYER_BCRYPT_COST = 10;

const CATEGORIES: OfferCategory[] = ['CURRENCY_PACK', 'SKIN', 'BUNDLE'];
const PRICES_CENTS = [499, 999, 1499, 2499, 4999];
const STOCK_UNITS = [10, 20, 25, 40, 50, 100];
const OPENING_OFFSETS_MINUTES = [-1440, -60, 2, 30, 180, 1440, 2880];
const OFFERS_PER_GAME = 20;

function offersForGame(game: GameSeed, gameIndex: number, now: Date): OfferSeed[] {
  return Array.from({ length: OFFERS_PER_GAME }, (_, gameOfferIndex) => {
    const index = gameIndex * OFFERS_PER_GAME + gameOfferIndex;
    const number = String(gameOfferIndex + 1).padStart(2, '0');

    return {
      slug: `${game.offerPrefix}-${number}`,
      name: `${game.name} Drop ${number}`,
      gameSlug: game.slug,
      category: CATEGORIES[index % CATEGORIES.length],
      priceCents: PRICES_CENTS[index % PRICES_CENTS.length],
      stockUnits: STOCK_UNITS[index % STOCK_UNITS.length],
      opensAt: new Date(
        now.getTime() + OPENING_OFFSETS_MINUTES[index % OPENING_OFFSETS_MINUTES.length] * 60_000,
      ),
    };
  });
}

export async function seedDatabase(db: PrismaClient, now: Date = new Date()): Promise<SeedCounts> {
  for (const game of GAMES) {
    await db.game.upsert({
      where: { slug: game.slug },
      update: {},
      create: { slug: game.slug, name: game.name },
    });
  }

  const passwordHash = await bcrypt.hash(PLAYER_PASSWORD, PLAYER_BCRYPT_COST);
  for (const username of PLAYER_USERNAMES) {
    await db.player.upsert({
      where: { username },
      update: {},
      create: { username, passwordHash },
    });
  }

  const games = await db.game.findMany({
    where: { slug: { in: GAMES.map((game) => game.slug) } },
  });
  const gameIdBySlug = new Map(games.map((game) => [game.slug, game.id]));

  const offerSeeds = GAMES.flatMap((game, gameIndex) => offersForGame(game, gameIndex, now));
  for (const { gameSlug, ...offer } of offerSeeds) {
    const gameId = gameIdBySlug.get(gameSlug);
    if (!gameId) {
      throw new Error(`Seed data is missing game "${gameSlug}"`);
    }

    await db.offer.upsert({
      where: { slug: offer.slug },
      update: {},
      create: { ...offer, gameId },
    });
  }

  const [players, gameCount, offerCount] = await Promise.all([
    db.player.count(),
    db.game.count(),
    db.offer.count(),
  ]);

  return { players, games: gameCount, offers: offerCount };
}

const isEntryPoint =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntryPoint) {
  process.env.DATABASE_URL ??= config.databaseUrl;

  const db = new PrismaClient();
  try {
    const counts = await seedDatabase(db);
    console.log(
      `seed complete: ${counts.players} players, ${counts.games} games, ${counts.offers} offers`,
    );
  } finally {
    await db.$disconnect();
  }
}
