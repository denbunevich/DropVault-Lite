import type { FastifyInstance } from 'fastify';
import { paymentIdSchema, paymentNotFound } from './payments.schemas';
import type { PaymentService } from './payments.service';

export async function registerPublicPaymentRoutes(
  app: FastifyInstance,
  deps: { paymentService: PaymentService },
): Promise<void> {
  app.get<{ Params: { id: string }; Querystring: { token?: string } }>(
    '/api/public/payments/:id',
    async (request) => {
      const parsed = paymentIdSchema.safeParse(request.params.id);
      const token = request.query.token;
      if (!parsed.success || typeof token !== 'string' || token.length === 0) {
        throw paymentNotFound();
      }

      const payment = await deps.paymentService.getPublic(parsed.data, token);
      return { payment };
    },
  );
}
