import type { FastifyInstance } from 'fastify';
import type { createRequirePlayer } from '../../plugins/auth';
import {
  reservationIdSchema,
  reservationNotFound,
} from '../reservations/reservations.schemas';
import { paymentIdSchema, paymentNotFound } from './payments.schemas';
import type { PaymentService } from './payments.service';

export async function registerPaymentRoutes(
  app: FastifyInstance,
  deps: {
    paymentService: PaymentService;
    requirePlayer: ReturnType<typeof createRequirePlayer>;
  },
): Promise<void> {
  const { paymentService, requirePlayer } = deps;

  app.post<{ Params: { id: string } }>(
    '/api/reservations/:id/payment',
    { preHandler: requirePlayer },
    async (request, reply) => {
      const parsed = reservationIdSchema.safeParse(request.params.id);
      if (!parsed.success) {
        throw reservationNotFound();
      }

      const payment = await paymentService.start(
        request.player!.id,
        parsed.data,
      );

      return reply.status(201).send({ payment });
    },
  );

  app.get<{ Params: { id: string } }>(
    '/api/payments/:id/status',
    { preHandler: requirePlayer },
    async (request) => {
      const parsed = paymentIdSchema.safeParse(request.params.id);
      if (!parsed.success) {
        throw paymentNotFound();
      }

      const payment = await paymentService.status(
        request.player!.id,
        parsed.data,
      );

      return { payment };
    },
  );
}
