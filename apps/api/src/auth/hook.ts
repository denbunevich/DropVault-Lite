import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { AuthService } from './service';
import { AppError } from '../errors';

declare module 'fastify' {
  interface FastifyRequest {
    player: { id: string; username: string } | null;
  }
}

export function createRequirePlayer(authService: AuthService) {
  return async function requirePlayer(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const token = request.cookies?.dv_session;
    if (!token) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required');
    }

    const player = await authService.authenticate(token);
    if (!player) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Invalid or expired session');
    }

    request.player = player;
  };
}