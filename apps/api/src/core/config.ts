function numberFromEnv(value: string | undefined, fallback: number): number {
  if (value === undefined || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export const config = {
  databaseUrl:
    process.env.DATABASE_URL ?? 'postgresql://dropvault:dropvault@localhost:5432/dropvault',
  testDatabaseUrl:
    process.env.TEST_DATABASE_URL ??
    'postgresql://dropvault:dropvault@localhost:5432/dropvault_test',
  port: numberFromEnv(process.env.PORT, 4000),
  webOrigin: process.env.WEB_ORIGIN ?? 'http://localhost:5173',
  mockProviderUrl: process.env.MOCK_PROVIDER_URL ?? 'http://localhost:4001',
  reservationTtlMinutes: numberFromEnv(process.env.RESERVATION_TTL_MINUTES, 5),
  expirySweepIntervalMs: numberFromEnv(process.env.EXPIRY_SWEEP_INTERVAL_MS, 5000),
  sessionTtlDays: numberFromEnv(process.env.SESSION_TTL_DAYS, 7),
};
