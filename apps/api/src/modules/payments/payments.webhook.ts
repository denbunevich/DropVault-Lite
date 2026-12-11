import type { FastifyInstance } from 'fastify';
import { invalidWebhook, webhookSchema } from './payments.schemas';
import type { PaymentService } from './payments.service';

export async function registerWebhookRoutes(
  app: FastifyInstance,
  deps: { paymentService: PaymentService },
): Promise<void> {
  const { paymentService } = deps;

  app.post('/webhooks/payments', async (request, reply) => {
    const parsed = webhookSchema.safeParse(request.body);
    if (!parsed.success) {
      throw invalidWebhook();
    }

    const outcome = await paymentService.handleWebhook(parsed.data);

    return reply.status(200).send({ received: true, outcome });
  });
}
