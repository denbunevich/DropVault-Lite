import { PrismaClient } from '@prisma/client';

export const db = new PrismaClient();

const TABLES = [
  '"PaymentEvent"',
  '"Payment"',
  '"Order"',
  '"Reservation"',
  '"Offer"',
  '"Game"',
  '"Session"',
  '"Player"',
].join(', ');

export async function resetDb(): Promise<void> {
  await db.$executeRawUnsafe(`TRUNCATE TABLE ${TABLES} RESTART IDENTITY CASCADE`);
}
