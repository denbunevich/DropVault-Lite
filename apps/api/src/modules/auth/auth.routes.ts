import type { FastifyInstance } from 'fastify';
import { loginSchema } from '@dropvault/shared';
import { config } from '../../core/config';
import type { createRequirePlayer } from '../../plugins/auth';
import type { AuthService } from './auth.service';

export async function registerAuthRoutes(
  app: FastifyInstance,
  deps: {
    authService: AuthService;
    requirePlayer: ReturnType<typeof createRequirePlayer>;
  },
): Promise<void> {
  const { authService, requirePlayer } = deps;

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
