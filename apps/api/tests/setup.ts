import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';

const rootDir = fileURLToPath(new URL('../../../', import.meta.url));

loadEnv({ path: resolve(rootDir, '.env') });

process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://dropvault:dropvault@localhost:5432/dropvault_test';
process.env.NODE_ENV = 'test';
