import { PrismaClient } from '@prisma/client';
import { afterAll, expect, it } from 'vitest';
import { buildApp } from '../src/app';

const db = new PrismaClient();
afterAll(async () => { await db.$disconnect(); });

it('serves health', async () => {
  const app = await buildApp({ db });
  const res = await app.inject({ method: 'GET', url: '/health' });
  expect(res.statusCode).toBe(200);
  expect(res.json()).toEqual({ ok: true });
  await app.close();
});
