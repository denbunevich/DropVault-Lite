import { db } from '../src/db';

// Task 1 placeholder: Task 2 replaces this with the idempotent demo seed.

try {
  const [players, games, offers] = await Promise.all([
    db.player.count(),
    db.game.count(),
    db.offer.count(),
  ]);
  console.log(`seed ready: ${players} players, ${games} games, ${offers} offers`);
} finally {
  await db.$disconnect();
}
