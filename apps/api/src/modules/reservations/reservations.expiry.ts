import type { FastifyBaseLogger } from 'fastify';
import type { ReservationService } from './reservations.service';

export function startExpirySweeper(opts: {
  service: ReservationService;
  intervalMs: number;
  logger: FastifyBaseLogger;
}): NodeJS.Timeout {
  const { service, intervalMs, logger } = opts;

  const handle = setInterval(() => {
    void service.expireDue().catch((error: unknown) => {
      logger.error({ err: error }, 'reservation expiry sweep failed');
    });
  }, intervalMs);

  handle.unref();
  return handle;
}
