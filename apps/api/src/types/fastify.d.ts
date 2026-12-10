import type { PrismaClient } from '@prisma/client';
import { type Clock } from '../clock';
import type { PlayerDto } from '@dropvault/shared';

declare module 'fastify' {
  interface FastifyInstance {
    db: PrismaClient;
    clock: Clock;
  }

  interface FastifyRequest {
    player: PlayerDto | null;
  }
}