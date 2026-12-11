import { buildApp } from './app';
import { systemClock } from './core/clock';
import { config } from './core/config';
import { db } from './core/db';

const app = await buildApp({ db, clock: systemClock });

async function shutdown(signal: string): Promise<void> {
  app.log.info({ signal }, 'shutting down');
  await app.close();
  await db.$disconnect();
}

process.once('SIGINT', () => {
  void shutdown('SIGINT').then(() => process.exit(0));
});
process.once('SIGTERM', () => {
  void shutdown('SIGTERM').then(() => process.exit(0));
});

try {
  await app.listen({ port: config.port, host: '0.0.0.0' });
} catch (error) {
  app.log.error(error);
  await db.$disconnect();
  process.exit(1);
}
