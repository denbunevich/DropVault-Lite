import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import type { PrismaClient } from '@prisma/client';
import { type Clock, systemClock } from './clock';
import { AppError } from './errors';
import { registerAuthRoutes } from './routes/auth';
import { registerOfferRoutes } from './offers/routes';

// Types are declared in ./types/fastify.d.ts

export interface AppDeps {
  db: PrismaClient;
  clock?: Clock;
  startSweeper?: boolean;
}

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({ logger: process.env.NODE_ENV !== 'test' });

  app.decorate('db', deps.db);
  app.decorate('clock', deps.clock ?? systemClock);

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      return reply
        .status(error.statusCode)
        .send({ error: { code: error.code, message: error.message } });
    }

    request.log.error(error);
    return reply
      .status(500)
      .send({ error: { code: 'INTERNAL', message: 'Internal error' } });
  });

  await app.register(cookie);

  await registerAuthRoutes(app);
  await registerOfferRoutes(app);

  app.get('/health', async () => ({ ok: true }));

  return app;
}
