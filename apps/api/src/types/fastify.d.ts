import type { PlayerDto } from '@dropvault/shared';

declare module 'fastify' {
  interface FastifyRequest {
    player: PlayerDto | null;
  }
}
