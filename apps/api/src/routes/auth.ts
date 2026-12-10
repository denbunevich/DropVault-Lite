import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AuthService } from '../auth/service';
import { createRequirePlayer } from '../auth/hook';
import { AppError } from '../errors';
import { loginSchema } from '@dropvault/shared';
import { config } from '../config';

export async function registerAuthRoutes(app: FastifyInstance): Promise<void> {
  const authService = new AuthService({
    db: app.db,
    clock: app.clock,
    sessionTtlDays: config.sessionTtlDays,
  });

  const requirePlayer = createRequirePlayer(authService);

  app.post('/api/auth/login', async (request, reply) => {
    const { username, password } = loginSchema.parse(request.body);

    const { player, token, expiresAt } = await authService.login(username, password);

    const cookieOptions = {
      httpOnly: true,
      sameSite: 'lax' as const,
      path: '/',
      secure: process.env.NODE_ENV === 'production',
      maxAge: config.sessionTtlDays * 24 * 60 * 60,
    };

    reply.setCookie('dv_session', token, cookieOptions);

    return { player };
  });

  app.post(
    '/api/auth/logout',
    { preHandler: requirePlayer },
    async (request, reply) => {
      const token = request.cookies.dv_session;
      if (token) {
        await authService.logout(token);
      }

      reply.clearCookie('dv_session', { path: '/' });
      return reply.status(204).send();
    },
  );

  app.get('/api/auth/me', { preHandler: requirePlayer }, async (request) => {
    return { player: request.player! };
  });
}