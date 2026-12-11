import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import type { PrismaClient } from '@prisma/client';
import { type Clock, systemClock } from './core/clock';
import { config } from './core/config';
import { createRequirePlayer } from './plugins/auth';
import { registerErrorHandler } from './plugins/error-handler';
import { registerAuthRoutes } from './modules/auth/auth.routes';
import { AuthService } from './modules/auth/auth.service';
import { registerGameRoutes } from './modules/games/games.routes';
import { registerOfferRoutes } from './modules/offers/offers.routes';
import { OffersService } from './modules/offers/offers.service';
import { registerPublicPaymentRoutes } from './modules/payments/payments.public';
import { registerPurchaseRoutes } from './modules/purchases/purchases.routes';
import { PurchasesService } from './modules/purchases/purchases.service';
import { registerPaymentRoutes } from './modules/payments/payments.routes';
import { PaymentService } from './modules/payments/payments.service';
import { registerWebhookRoutes } from './modules/payments/payments.webhook';
import { startExpirySweeper } from './modules/reservations/reservations.expiry';
import { registerReservationRoutes } from './modules/reservations/reservations.routes';
import { ReservationService } from './modules/reservations/reservations.service';

// Types are declared in ./types/fastify.d.ts

export interface AppDeps {
  db: PrismaClient;
  clock?: Clock;
  startSweeper?: boolean;
  reservationTtlMinutes?: number;
}

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({ logger: process.env.NODE_ENV !== 'test' });
  const clock = deps.clock ?? systemClock;

  await app.register(cookie);
  registerErrorHandler(app);

  // Bodyless POSTs (payment start, logout) may still carry a JSON
  // content-type from generic clients; treat an empty body as {} instead
  // of Fastify's default FST_ERR_CTP_EMPTY_JSON_BODY rejection.
  app.addContentTypeParser(
    'application/json',
    { parseAs: 'string' },
    (_request, body, done) => {
      const text = Buffer.isBuffer(body) ? body.toString('utf8') : body;

      if (text.length === 0) {
        done(null, {});
        return;
      }

      try {
        done(null, JSON.parse(text) as unknown);
      } catch {
        const parseError = new Error('Invalid JSON body') as Error & {
          statusCode: number;
          code: string;
        };
        parseError.statusCode = 400;
        parseError.code = 'FST_ERR_CTP_INVALID_JSON';
        done(parseError);
      }
    },
  );

  const authService = new AuthService({
    db: deps.db,
    clock,
    sessionTtlDays: config.sessionTtlDays,
  });
  const requirePlayer = createRequirePlayer(authService);
  const reservationService = new ReservationService({
    db: deps.db,
    clock,
    ttlMinutes: deps.reservationTtlMinutes ?? config.reservationTtlMinutes,
  });
  const offersService = new OffersService({
    db: deps.db,
    clock,
    expireDue: () => reservationService.expireDue(),
  });
  const paymentService = new PaymentService({
    db: deps.db,
    clock,
    reservationService,
    providerBaseUrl: config.mockProviderUrl,
  });
  const purchasesService = new PurchasesService({ db: deps.db });

  await registerAuthRoutes(app, { authService, requirePlayer });
  await registerOfferRoutes(app, { offersService });
  await registerGameRoutes(app, { db: deps.db });
  await registerReservationRoutes(app, { reservationService, requirePlayer });
  await registerPaymentRoutes(app, { paymentService, requirePlayer });
  await registerPublicPaymentRoutes(app, { paymentService });
  await registerWebhookRoutes(app, { paymentService });
  await registerPurchaseRoutes(app, { purchasesService, requirePlayer });

  app.get('/health', async () => ({ ok: true }));

  const shouldSweep =
    deps.startSweeper !== false && process.env.NODE_ENV !== 'test';
  if (shouldSweep) {
    const sweeper = startExpirySweeper({
      service: reservationService,
      intervalMs: config.expirySweepIntervalMs,
      logger: app.log,
    });
    app.addHook('onClose', async () => {
      clearInterval(sweeper);
    });
  }

  return app;
}
