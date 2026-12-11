import type { FastifyInstance } from 'fastify';
import { reserveSchema } from '@dropvault/shared';
import type { createRequirePlayer } from '../../plugins/auth';
import {
  invalidQuantity,
  reservationIdSchema,
  reservationNotFound,
} from './reservations.schemas';
import type { ReservationService } from './reservations.service';

export async function registerReservationRoutes(
  app: FastifyInstance,
  deps: {
    reservationService: ReservationService;
    requirePlayer: ReturnType<typeof createRequirePlayer>;
  },
): Promise<void> {
  const { reservationService, requirePlayer } = deps;

  app.post(
    '/api/reservations',
    { preHandler: requirePlayer },
    async (request, reply) => {
      const parsed = reserveSchema.safeParse(request.body);
      if (!parsed.success) {
        throw invalidQuantity();
      }

      const reservation = await reservationService.reserve(
        request.player!.id,
        parsed.data.offerId,
        parsed.data.quantity,
      );

      return reply.status(201).send({ reservation });
    },
  );

  app.get<{ Params: { id: string } }>(
    '/api/reservations/:id',
    { preHandler: requirePlayer },
    async (request) => {
      const parsed = reservationIdSchema.safeParse(request.params.id);
      if (!parsed.success) {
        throw reservationNotFound();
      }

      const reservation = await reservationService.getForPlayer(
        parsed.data,
        request.player!.id,
      );
      if (!reservation) {
        throw reservationNotFound();
      }

      return { reservation };
    },
  );
}
