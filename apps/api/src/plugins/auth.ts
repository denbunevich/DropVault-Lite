import type { FastifyRequest } from 'fastify';
import { AppError } from '../core/errors';
import type { AuthService } from '../modules/auth/auth.service';

export function createRequirePlayer(authService: AuthService) {
  return async function requirePlayer(request: FastifyRequest): Promise<void> {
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
