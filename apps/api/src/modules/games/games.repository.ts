import type { PrismaClient } from '@prisma/client';
import type { GameDto } from '@dropvault/shared';

export async function listGames(db: PrismaClient): Promise<GameDto[]> {
  const games = await db.game.findMany({ orderBy: { name: 'asc' } });
  return games.map((game) => ({
    id: game.id,
    slug: game.slug,
    name: game.name,
  }));
}
