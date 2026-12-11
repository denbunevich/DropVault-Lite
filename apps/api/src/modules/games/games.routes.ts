import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { listGames } from './games.repository';

export async function registerGameRoutes(
  app: FastifyInstance,
  deps: { db: PrismaClient },
): Promise<void> {
  app.get('/api/games', async () => {
    const games = await listGames(deps.db);
    return { games };
  });
}
