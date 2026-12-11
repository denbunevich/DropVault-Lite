import type { FastifyInstance } from 'fastify';
import type { createRequirePlayer } from '../../plugins/auth';
import type { PurchasesService } from './purchases.service';

export async function registerPurchaseRoutes(
  app: FastifyInstance,
  deps: {
    purchasesService: PurchasesService;
    requirePlayer: ReturnType<typeof createRequirePlayer>;
  },
): Promise<void> {
  const { purchasesService, requirePlayer } = deps;

  app.get(
    '/api/purchases',
    { preHandler: requirePlayer },
    async (request) => {
      const orders = await purchasesService.list(request.player!.id);
      return { orders };
    },
  );
}
