import { execSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';

const rootDir = fileURLToPath(new URL('../../../', import.meta.url));
const apiDir = fileURLToPath(new URL('..', import.meta.url));

export default async function setup(): Promise<void> {
  loadEnv({ path: resolve(rootDir, '.env') });

  const testDatabaseUrl =
    process.env.TEST_DATABASE_URL ??
    'postgresql://dropvault:dropvault@localhost:5432/dropvault_test';

  execSync('npx prisma migrate deploy', {
    cwd: apiDir,
    env: { ...process.env, DATABASE_URL: testDatabaseUrl },
    stdio: 'inherit',
  });
}
