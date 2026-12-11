# DropVault Lite Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build DropVault Lite, a full-stack limited-drop store with race-safe pooled inventory, expiring reservations, webhook-confirmed orders, seeded demo data, and the two required proof tests.

**Architecture:** An npm-workspaces monorepo with a Fastify + Prisma + PostgreSQL API, a Vite + React frontend, and a separate Express mock payment provider. Inventory is held in PostgreSQL counters guarded by an atomic conditional `UPDATE` and database `CHECK` constraints. Reservations expire through both lazy expiry on read/write and a periodic sweeper. Orders are created only inside the idempotent webhook transaction.

**Tech Stack:** Node.js 20+ (use Node 22 LTS), TypeScript 5.7+, Fastify 5, Prisma 6, PostgreSQL 16, Zod, React 19, Vite 6, React Router 7, TanStack Query 5, Vitest 3, Testing Library, Express 5, Docker Compose.

**Spec:** `docs/specs/dropvault-lite-brief.md` (transcribed from `FullStack_DropVault_Lite_Candidate_Brief.pdf`).

**Design:** `docs/superpowers/specs/2026-12-11-api-feature-modules-design.md` (API feature-module layout).

## Global Constraints

- Node.js >= 20, npm >= 10. PostgreSQL 16 from `docker-compose.yml`. Commit `package-lock.json`.
- Money is an integer number of cents in `USD`. All timestamps are UTC; API returns ISO strings.
- Pooled stock only. Invariant: `reservedUnits >= 0`, `soldUnits >= 0`, and `reservedUnits + soldUnits <= stockUnits`, enforced in the database and checked in tests.
- Reservations hold 1–3 units, are all-or-nothing, and last `RESERVATION_TTL_MINUTES` (default 5). They cannot be extended or renewed.
- A purchase is confirmed only by the payment webhook, never by the browser redirect. Duplicate webhooks must not create a second order.
- Authorization is enforced on the server: a player may only read their own reservations, payments and purchases. Non-owner reads return `404` to avoid leaking existence.
- No registration, no real payments, no Redis, no queue, no admin template, no UI component library. Plain CSS is fine.
- `README.md` must start the system in 3 commands or fewer. Default local database credentials are demo-only and may be committed as defaults.
- Keep a real commit history; one commit per task, never squash.
- `AI_LOG.md` must contain the real prompts in order. Do not fabricate Claude sessions. If any work was done with a different tool, say so truthfully.
- Every test must be deterministic: no sleeps, no dependence on wall-clock time, no fixed ports in tests.
- `CLAUDE.md` and `AGENTS.md` are mirrors. Every task that changes commands, architecture, inventory rules or style updates both files in lockstep; never let one drift from the other.

## Review Focus

These are the input classes most likely to break the system even though the brief does not spell them out. Each line names the test that pins it.

1. **Concurrent reserve attempts on one offer.** Two hundred players hitting a 20-unit offer must produce exactly 20 reservations and never a negative counter. Pinned by Task 5's `"200 parallel reservations on 20 units produce exactly 20 successes"`.
2. **Duplicate webhook with a different event id.** A provider retry that generates a new id must not create a second order for the same payment. Pinned by Task 8's `"a duplicate succeeded webhook creates exactly one order"` and `"a succeeded webhook confirms exactly one order"`.
3. **Late success after expiry and resale.** A succeeded webhook for an expired reservation whose units were resold must not create an order, must not steal the new buyer's units, and must be recorded for refund. Pinned by Task 8's `"a late succeeded webhook does not take units from a resale"`.
4. **Invalid reservation input.** Quantity `0`, `4`, a non-integer, or a drop before `opensAt` must return a 4xx and leave every counter unchanged. Pinned by Task 5's `"rejects reservation before open and quantities outside 1-3"` and `"multi-unit reservations are all-or-nothing"`.
5. **Cross-player access.** Player A must not read player B's reservation, payment status, or purchases, even by guessing ids. Pinned by Task 9's `"returns 404 for another player's reservation, payment and purchase data"`.

## File Structure

```text
dropvault-lite/
├─ package.json                     # workspaces, dev/test/verify scripts
├─ package-lock.json
├─ tsconfig.base.json
├─ docker-compose.yml               # PostgreSQL 16 + test database init
├─ docker/init-test-db.sql
├─ .env.example                     # documented defaults; no .env required
├─ .gitignore
├─ README.md                        # written in Task 14
├─ DECISIONS.md                     # written in Task 14
├─ AI_LOG.md                        # written in Task 14
├─ CLAUDE.md                        # written in Task 1, finalized in Task 14
├─ AGENTS.md                        # mirror of CLAUDE.md, same lifecycle
├─ docs/
│  ├─ specs/dropvault-lite-brief.md
│  └─ superpowers/plans/2026-12-10-dropvault-lite.md
├─ packages/shared/
│  ├─ package.json
│  └─ src/index.ts                  # DTOs, enums, Zod request schemas
├─ apps/api/
│  ├─ package.json
│  ├─ tsconfig.json
│  ├─ vitest.config.ts
│  ├─ prisma/schema.prisma
│  ├─ prisma/migrations/...         # includes CHECK constraints
│  ├─ prisma/seed.ts
│  ├─ src/app.ts                    # composition root: buildApp(), plugins + modules
│  ├─ src/server.ts                 # process entry point + sweeper lifecycle
│  ├─ src/core/{clock,config,db,errors}.ts
│  ├─ src/plugins/{error-handler,auth}.ts
│  ├─ src/modules/
│  │  ├─ auth/{auth.routes,auth.service,auth.repository,session}.ts
│  │  ├─ offers/{offers.routes,offers.service,offers.repository,offers.mapper,offers.schemas}.ts
│  │  ├─ games/{games.routes,games.repository}.ts
│  │  ├─ reservations/{reservations.routes,reservations.service,reservations.repository,reservations.expiry,reservations.schemas}.ts
│  │  ├─ payments/{payments.routes,payments.service,payments.repository,payments.webhook,payments.public,payments.schemas}.ts
│  │  └─ purchases/{purchases.routes,purchases.service,purchases.repository,purchases.mapper}.ts
│  ├─ src/types/fastify.d.ts        # request.player typing only
│  └─ tests/                        # integration + proof tests, factories
├─ apps/web/
│  ├─ package.json
│  ├─ vite.config.ts
│  ├─ index.html
│  └─ src/
│     ├─ main.tsx, routes.tsx, App.tsx
│     ├─ api/client.ts
│     ├─ auth/AuthProvider.tsx
│     ├─ components/                # Countdown, OfferCard, OfferFilters, ReserveDialog
│     ├─ pages/                     # Login, Offers, CheckoutResult, Purchases
│     ├─ lib/navigation.ts
│     └─ styles.css
└─ apps/mock-pay/
   ├─ package.json
   ├─ src/app.ts                    # buildProviderApp()
   ├─ src/server.ts
   └─ test/app.test.ts
```

---

### Task 1: Monorepo foundation, schema, and health endpoint

**Files:**
- Create: `package.json`, `tsconfig.base.json`, `.gitignore`, `.env.example`, `docker-compose.yml`, `docker/init-test-db.sql`
- Create: `packages/shared/package.json`, `packages/shared/src/index.ts`
- Create: `apps/api/package.json`, `apps/api/tsconfig.json`, `apps/api/vitest.config.ts`, `apps/api/prisma/schema.prisma`, `apps/api/src/{app,server}.ts`, `apps/api/src/core/{config,db,clock,errors}.ts`, `apps/api/tests/{setup,global-setup,health.test}.ts`
- Create: minimal `apps/web` (Vite React placeholder) and `apps/mock-pay` (Express `/health` placeholder) so the root `npm run dev` works from day one
- Create: `CLAUDE.md`, `AGENTS.md` and `AI_LOG.md` skeletons; append real prompts to `AI_LOG.md` after each task instead of reconstructing them at the end

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `packages/shared/src/index.ts`: `OfferCategory`, `ReservationStatus`, `OrderStatus`, `PaymentStatus`, `PlayerDto`, `GameDto`, `OfferDto`, `ReservationDto`, `PaymentDto`, `PaymentStatusDto`, `PublicPaymentDto`, `OrderDto`.
  - `apps/api/src/core/clock.ts`: `interface Clock { now(): Date }`, `const systemClock: Clock`.
  - `apps/api/src/core/errors.ts`: `class AppError extends Error { constructor(statusCode: number, code: string, message: string) }`.
  - `apps/api/src/app.ts`: `interface AppDeps { db: PrismaClient; clock?: Clock; startSweeper?: boolean }`, `function buildApp(deps: AppDeps): Promise<FastifyInstance>`.
  - `GET /health` → `200 { "ok": true }`.

- [ ] **Step 1: Create the workspace and Docker files**

Root `package.json` must define workspaces `["apps/*", "packages/*"]`, `"private": true`, `"type": "module"`, and these scripts:

```json
{
  "scripts": {
    "postinstall": "npm run db:generate -w @dropvault/api",
    "dev": "npm run db:setup && concurrently -n api,web,pay -c blue,green,magenta \"npm:dev -w @dropvault/api\" \"npm:dev -w @dropvault/web\" \"npm:dev -w @dropvault/mock-pay\"",
    "db:setup": "npm run db:migrate -w @dropvault/api && npm run db:seed -w @dropvault/api",
    "test": "npm run test -w @dropvault/api && npm run test -w @dropvault/mock-pay && npm run test -w @dropvault/web",
    "typecheck": "npm run typecheck --workspaces --if-present",
    "build": "npm run build --workspaces --if-present",
    "verify": "npm run typecheck && npm test && npm run build"
  }
}
```

Add root dev dependencies `concurrently`. The API dependencies are `fastify`, `@fastify/cookie`, `@prisma/client`, `bcryptjs`, `zod`, `dotenv`; dev dependencies include `prisma`, `tsx`, `typescript`, `vitest`, and `dotenv-cli`. Use `docker-compose.yml` with PostgreSQL 16, user/password/database `dropvault`, port `5432`, a named volume, a healthcheck, and a read-only mount of `docker/init-test-db.sql` that runs `CREATE DATABASE dropvault_test;`. Defaults are local demo credentials.

`.env.example` documents:

```dotenv
DATABASE_URL=postgresql://dropvault:dropvault@localhost:5432/dropvault
TEST_DATABASE_URL=postgresql://dropvault:dropvault@localhost:5432/dropvault_test
PORT=4000
WEB_ORIGIN=http://localhost:5173
MOCK_PROVIDER_URL=http://localhost:4001
RESERVATION_TTL_MINUTES=5
EXPIRY_SWEEP_INTERVAL_MS=5000
SESSION_TTL_DAYS=7
```

The app must run with no `.env` file: `config.ts` supplies the same values as defaults, and `db.ts` sets `process.env.DATABASE_URL ??= config.databaseUrl` before constructing `PrismaClient`. Prisma CLI scripts use `dotenv -e ../../.env.example -- prisma ...` so migrations work without a local `.env`.

API `package.json` scripts:

```json
{
  "dev": "tsx watch src/server.ts",
  "start": "tsx src/server.ts",
  "typecheck": "tsc --noEmit",
  "test": "vitest run",
  "test:watch": "vitest",
  "db:generate": "dotenv -e ../../.env.example -- prisma generate",
  "db:migrate": "dotenv -e ../../.env.example -- prisma migrate deploy",
  "db:migrate:dev": "dotenv -e ../../.env.example -- prisma migrate dev",
  "db:seed": "tsx prisma/seed.ts",
  "build": "tsc --noEmit"
}
```

`apps/web/package.json` scripts: `dev` (`vite --port 5173`), `build` (`tsc --noEmit && vite build`), `typecheck` (`tsc --noEmit`), `test` (`vitest run`). Its dependencies are `react`, `react-dom`, `react-router-dom`, `@tanstack/react-query`; dev dependencies are `vite`, `@vitejs/plugin-react`, `typescript`, `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`, `@types/react`, `@types/react-dom`. `apps/mock-pay/package.json` scripts: `dev` (`tsx watch src/server.ts`), `start` (`tsx src/server.ts`), `typecheck` (`tsc --noEmit`), `test` (`vitest run`), `build` (`tsc --noEmit`); dependencies `express`, `dotenv`; dev dependencies `tsx`, `typescript`, `vitest`, `supertest`, `@types/express`, `@types/supertest`, `@types/node`.

- [ ] **Step 2: Write the shared DTOs**

`packages/shared/src/index.ts` exports the types above. Use these exact shapes:

```ts
export type OfferCategory = 'CURRENCY_PACK' | 'SKIN' | 'BUNDLE';
export type ReservationStatus = 'ACTIVE' | 'CONFIRMED' | 'EXPIRED';
export type OrderStatus = 'CONFIRMED';
export type PaymentStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'LATE_SUCCEEDED';

export interface PlayerDto { id: string; username: string }
export interface GameDto { id: string; slug: string; name: string }
export interface OfferDto {
  id: string; slug: string; name: string; game: GameDto; category: OfferCategory;
  priceCents: number; currency: string; opensAt: string;
  stockUnits: number; reservedUnits: number; soldUnits: number;
  availableUnits: number; isLive: boolean;
}
export interface ReservationDto {
  id: string; offer: OfferDto; quantity: number; status: ReservationStatus;
  expiresAt: string; createdAt: string;
}
export interface PaymentDto {
  id: string; reservationId: string; amountCents: number; currency: string;
  status: PaymentStatus; payUrl: string;
}
export interface PaymentStatusDto { id: string; status: PaymentStatus; orderId: string | null }
export interface PublicPaymentDto {
  id: string; amountCents: number; currency: string; status: PaymentStatus;
  offerName: string; quantity: number; reservationExpiresAt: string;
}
export interface OrderDto {
  id: string; offer: { id: string; name: string; gameName: string };
  quantity: number; amountCents: number; currency: string;
  status: OrderStatus; createdAt: string;
}
export interface ApiErrorBody { error: { code: string; message: string } }
```

Add Zod request schemas in the same file: `loginSchema` (`username` 1–50, `password` 1–100), `reserveSchema` (`offerId` uuid, `quantity` integer 1–3), `webhookSchema` (`eventId` min 1, `paymentId` uuid, `type` enum `payment.succeeded | payment.failed`, `occurredAt` ISO datetime).

- [ ] **Step 3: Create the Prisma schema and migration**

Use Prisma models `Player`, `Session`, `Game`, `Offer`, `Reservation`, `Payment`, `PaymentEvent`, `Order` with these fields:

- `Player`: `id uuid`, `username unique`, `passwordHash`, `createdAt`.
- `Session`: `id`, `tokenHash unique`, `playerId`, `expiresAt`, `createdAt`.
- `Game`: `id`, `slug unique`, `name`.
- `Offer`: `id`, `slug unique`, `name`, `gameId`, `category`, `priceCents`, `currency` default `USD`, `opensAt`, `stockUnits`, `reservedUnits` default 0, `soldUnits` default 0, `createdAt`.
- `Reservation`: `id`, `playerId`, `offerId`, `quantity`, `status` default `ACTIVE`, `expiresAt`, `createdAt`, `confirmedAt?`; one optional `Order`, one optional `Payment`.
- `Payment`: `id`, `reservationId unique`, `playerId`, `amountCents`, `currency`, `status` default `PENDING`, `providerToken unique`, `createdAt`, `updatedAt`.
- `PaymentEvent`: `id`, `providerEventId unique`, `paymentId`, `type`, `payload Json`, `receivedAt`.
- `Order`: `id`, `reservationId unique`, `playerId`, `offerId`, `quantity`, `amountCents`, `currency`, `status` default `CONFIRMED`, `createdAt`.

Enums: `OfferCategory`, `ReservationStatus`, `PaymentStatus`, `OrderStatus` (values in Step 2). Add indexes on `Offer(gameId, category)`, `Offer(opensAt)`, `Reservation(playerId, createdAt)`, `Reservation(offerId, status, expiresAt)`, `Payment(playerId, createdAt)`, `Order(playerId, createdAt)`.

Create the migration with:

```bash
npm run db:migrate:dev -w @dropvault/api -- --name init --create-only
```

Append this SQL to the generated migration before applying it:

```sql
ALTER TABLE "Offer"
  ADD CONSTRAINT "Offer_stockUnits_nonnegative" CHECK ("stockUnits" >= 0),
  ADD CONSTRAINT "Offer_reservedUnits_nonnegative" CHECK ("reservedUnits" >= 0),
  ADD CONSTRAINT "Offer_soldUnits_nonnegative" CHECK ("soldUnits" >= 0),
  ADD CONSTRAINT "Offer_units_within_stock"
    CHECK ("reservedUnits" + "soldUnits" <= "stockUnits");
ALTER TABLE "Reservation"
  ADD CONSTRAINT "Reservation_quantity_range" CHECK (quantity BETWEEN 1 AND 3);
ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_amount_nonnegative" CHECK ("amountCents" >= 0);
```

Then apply:

```bash
docker compose up -d
npm install
npm run db:migrate -w @dropvault/api
```

Expected: migration applies to `dropvault`; `docker compose ps` shows the database healthy.

- [ ] **Step 4: Write the failing health test**

`apps/api/tests/health.test.ts`:

```ts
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
```

- [ ] **Step 5: Run the test to verify it fails**

Run: `npm run test -w @dropvault/api -- tests/health.test.ts`

Expected: FAIL because `../src/app` does not exist yet.

- [ ] **Step 6: Implement the API shell**

`app.ts` registers `@fastify/cookie`, the JSON error handler, and the health route; module registration arrives in Tasks 3–4 and the error handler moves to `plugins/error-handler.ts` in Task 4b. `core/` holds `config`, `db`, `clock` and `errors`. `server.ts` constructs one `PrismaClient`, calls `buildApp({ db, clock: systemClock })`, listens on `config.port` (`0.0.0.0`), and closes the app and database on `SIGINT`/`SIGTERM`.

The error handler maps `AppError` to `{ error: { code, message } }` with its status; unknown errors return `500 { error: { code: 'INTERNAL', message: 'Internal error' } }` and are logged.

- [ ] **Step 7: Run the test to verify it passes**

Run: `npm run test -w @dropvault/api -- tests/health.test.ts`

Expected: PASS.

Then run `npm run typecheck` and `npm run dev`; `GET http://localhost:4000/health` must return `{ "ok": true }`, and `http://localhost:5173` must render the placeholder.

Create the initial `CLAUDE.md` and `AGENTS.md` with the commands, architecture map and the three inventory rules from Global Constraints; keep the two files identical except for their titles. Create `AI_LOG.md` with the setup prompt and the prompt that produced this plan. These files are expanded in Task 14; from now on, append real prompts as work happens and update both guidance files in lockstep.

- [ ] **Step 8: Commit**

```bash
git init
git add .
git commit -m "chore: scaffold monorepo, database schema and health endpoint"
```

---

### Task 2: Seed data and test factories

**Files:**
- Create: `apps/api/prisma/seed.ts`
- Create: `apps/api/tests/{db,factories,seed.test}.ts`
- Modify: `apps/api/package.json` (`db:seed` already points at `tsx prisma/seed.ts`)

**Interfaces:**
- Consumes: Prisma models from Task 1.
- Produces:
  - `seedDatabase(db: PrismaClient, now?: Date): Promise<{ players: number; games: number; offers: number }>`
  - `tests/db.ts`: `const db: PrismaClient`, `resetDb(): Promise<void>`.
  - `tests/factories.ts`:
    - `createPlayer(db, input?: { username?: string; password?: string }): Promise<{ player: Player; password: string }>`
    - `createSession(db, playerId: string, input?: { now?: Date; ttlDays?: number }): Promise<{ token: string; expiresAt: Date }>`
    - `createOffer(db, overrides?: Partial<Offer> & { gameId?: string }): Promise<Offer>`
    - `createPlayerWithSession(db, username: string): Promise<{ player: Player; token: string }>`

- [ ] **Step 1: Write the failing seed test**

`apps/api/tests/seed.test.ts`:

```ts
import { beforeEach, expect, it } from 'vitest';
import { seedDatabase } from '../prisma/seed';
import { db, resetDb } from './db';

beforeEach(async () => { await resetDb(); });

it('seeds 40 offers across 2 games and 2 players, idempotently', async () => {
  const now = new Date('2026-12-10T12:00:00.000Z');
  await seedDatabase(db, now);
  await seedDatabase(db, now);
  expect(await db.game.count()).toBe(2);
  expect(await db.offer.count()).toBe(40);
  expect(await db.player.count()).toBe(2);
  const openingSoon = await db.offer.findFirst({
    where: { opensAt: { gt: now, lte: new Date(now.getTime() + 10 * 60_000) } },
  });
  expect(openingSoon).not.toBeNull();
  expect(await db.offer.count({ where: { opensAt: { lte: now } } })).toBeGreaterThan(0);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -w @dropvault/api -- tests/seed.test.ts`

Expected: FAIL because `prisma/seed` and `tests/db` do not exist.

- [ ] **Step 3: Implement the test database helpers and factories**

`tests/setup.ts` loads the root `.env` if present, then sets `DATABASE_URL` to `TEST_DATABASE_URL` (default `postgresql://dropvault:dropvault@localhost:5432/dropvault_test`) and `NODE_ENV=test`. `tests/global-setup.ts` runs `prisma migrate deploy` against the test database with `execSync`, using the same default URL. `vitest.config.ts` sets `environment: 'node'`, `globalSetup: ['./tests/global-setup.ts']`, `setupFiles: ['./tests/setup.ts']`, `fileParallelism: false`, and 30-second timeouts.

`resetDb` truncates `"PaymentEvent","Payment","Order","Reservation","Offer","Game","Session","Player"` with `RESTART IDENTITY CASCADE`. Factories insert rows through Prisma; `createPlayer` hashes with bcrypt cost 4 in tests; `createSession` hashes a random 32-byte base64url token with SHA-256 and stores it with `expiresAt = now + ttlDays`; `createOffer` creates a game unless `gameId` is supplied, generates a unique slug, and defaults to `stockUnits: 50`, `opensAt: new Date(Date.now() - 60_000)`, `priceCents: 1000`, category `SKIN`.

- [ ] **Step 4: Implement the seed**

`seedDatabase` upserts by natural keys and uses `update: {}` so re-running never resets inventory:

- Games: `nova-strike` “Nova Strike”, `arcane-realms` “Arcane Realms”.
- Players: `player1`, `player2`, password `dropvault123`, bcrypt cost 10.
- 40 offers: slugs `nova-01`…`nova-20`, `arcane-01`…`arcane-20`. Cycle categories `CURRENCY_PACK`, `SKIN`, `BUNDLE`; prices `[499, 999, 1499, 2499, 4999]`; stock `[10, 20, 25, 40, 50, 100]`; opening offsets in minutes `[-1440, -60, +2, +30, +180, +1440, +2880]` relative to `now`. The `+2` offer is the drop that opens during the demo; at least one negative offset is already live.

`prisma/seed.ts` calls `seedDatabase(new PrismaClient())`, prints the counts, and disconnects.

- [ ] **Step 5: Run the test to verify it passes**

Run: `npm run test -w @dropvault/api -- tests/seed.test.ts`

Expected: PASS.

Run `npm run db:setup` twice; both runs succeed and the second prints the same counts.

- [ ] **Step 6: Commit**

```bash
git add apps/api/prisma apps/api/tests apps/api/package.json package-lock.json
git commit -m "feat: seed two games, forty offers and two players"
```

---

### Task 3: Login and server-side sessions

**Files:**
- Create: `apps/api/src/modules/auth/{auth.service,auth.repository,session}.ts`, `apps/api/src/modules/auth/auth.routes.ts`, `apps/api/src/plugins/auth.ts`, `apps/api/src/types/fastify.d.ts`
- Create: `apps/api/tests/auth.test.ts`
- Modify: `apps/api/src/app.ts`

**Interfaces:**
- Consumes: `Player`, `Session`; `Clock`; factories and `db` helper.
- Produces:
  - `class AuthRepository { constructor(db: PrismaClient); findPlayerByUsername(username: string): Promise<Player | null>; createSession(input: { tokenHash: string; playerId: string; expiresAt: Date }): Promise<void>; findSessionWithPlayer(tokenHash: string): Promise<(Session & { player: Player }) | null>; deleteSession(id: string): Promise<void>; deleteSessionsByTokenHash(tokenHash: string): Promise<void> }`
  - `class AuthService { constructor(deps: { db: PrismaClient; clock: Clock; sessionTtlDays: number }); login(username: string, password: string): Promise<{ player: PlayerDto; token: string; expiresAt: Date }>; authenticate(token: string): Promise<PlayerDto | null>; logout(token: string): Promise<void> }`
  - `createRequirePlayer(authService: AuthService)` in `apps/api/src/plugins/auth.ts`; routes `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` registered by `registerAuthRoutes(app, { authService, requirePlayer })`.
  - Cookie name `dv_session`, `httpOnly: true`, `sameSite: 'lax'`, `path: '/'`, `secure` only when `NODE_ENV === 'production'`, max-age from `sessionTtlDays`.

- [ ] **Step 1: Write the failing auth tests**

`apps/api/tests/auth.test.ts`:

```ts
it('logs in a seeded player and rejects a bad password', async () => {
  const { password } = await createPlayer(db, { username: 'alice' });
  const ok = await app.inject({
    method: 'POST', url: '/api/auth/login',
    payload: { username: 'alice', password },
  });
  expect(ok.statusCode).toBe(200);
  expect(ok.json().player.username).toBe('alice');
  expect(ok.headers['set-cookie']).toContain('dv_session=');
  const bad = await app.inject({
    method: 'POST', url: '/api/auth/login',
    payload: { username: 'alice', password: 'wrong' },
  });
  expect(bad.statusCode).toBe(401);
  expect(bad.json().error.code).toBe('INVALID_CREDENTIALS');
});

it('returns the current player only with a valid session cookie', async () => {
  const { player, token } = await createPlayerWithSession(db, 'bob');
  expect((await app.inject({ url: '/api/auth/me' })).statusCode).toBe(401);
  const me = await app.inject({ url: '/api/auth/me', cookies: { dv_session: token } });
  expect(me.statusCode).toBe(200);
  expect(me.json().player.id).toBe(player.id);
});

it('logout invalidates the session', async () => {
  const { token } = await createPlayerWithSession(db, 'carol');
  expect((await app.inject({ method: 'POST', url: '/api/auth/logout', cookies: { dv_session: token } })).statusCode).toBe(204);
  expect((await app.inject({ url: '/api/auth/me', cookies: { dv_session: token } })).statusCode).toBe(401);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run test -w @dropvault/api -- tests/auth.test.ts`

Expected: FAIL with 404 for the auth routes.

- [ ] **Step 3: Implement sessions and auth routes**

Store only a SHA-256 hash of the session token in `modules/auth/session.ts`. `AuthService` owns the login/authenticate/logout use cases and delegates all Prisma reads and writes to `AuthRepository`. `authenticate` rejects `expiresAt <= clock.now()` and deletes expired rows lazily. `requirePlayer` in `plugins/auth.ts` reads `request.cookies.dv_session`, calls `authenticate`, sets `request.player`, and returns `401 UNAUTHENTICATED` otherwise. Extend Fastify’s types with `player: PlayerDto | null`; do not decorate `db` or `clock` on the instance.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm run test -w @dropvault/api -- tests/auth.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/auth apps/api/src/plugins/auth.ts apps/api/src/types apps/api/src/app.ts apps/api/tests/auth.test.ts
git commit -m "feat: add seeded-player login with server-side sessions"
```

---

### Task 4: Offer list API with search, filters and live state

**Files:**
- Create: `apps/api/src/modules/offers/{offers.routes,offers.service,offers.repository,offers.mapper,offers.schemas}.ts`
- Create: `apps/api/src/modules/games/{games.routes,games.repository}.ts`
- Create: `apps/api/tests/offers.test.ts`
- Modify: `apps/api/src/app.ts`

**Interfaces:**
- Consumes: `OfferDto`, `GameDto`; `Clock`.
- Produces:
  - `interface OfferFilters { search?: string; gameId?: string; category?: OfferCategory; opensFrom?: Date; opensTo?: Date; liveOnly?: boolean }` in `offers.service.ts`.
  - `class OffersService { constructor(deps: { db: PrismaClient; clock: Clock }); list(filters: OfferFilters): Promise<OfferDto[]>; getById(id: string): Promise<OfferDto | null> }`
  - `findOffers(db: PrismaClient, filters: OfferFilters): Promise<OfferWithGame[]>`, `findOfferById(db: PrismaClient, id: string): Promise<OfferWithGame | null>` in `offers.repository.ts`, where `type OfferWithGame = Prisma.OfferGetPayload<{ include: { game: true } }>`.
  - `toOfferDto(offer: OfferWithGame, now: Date): OfferDto` in `offers.mapper.ts`.
  - `offersQuerySchema`, `offerIdSchema` in `offers.schemas.ts`.
  - `registerOfferRoutes(app, { offersService })`; `registerGameRoutes(app, { db })`; `listGames(db: PrismaClient): Promise<GameDto[]>` in `games.repository.ts`.
  - `GET /api/offers` → `{ offers: OfferDto[] }`, sorted by `opensAt` ascending.
  - `GET /api/offers/:id` → `{ offer: OfferDto }` or `404 OFFER_NOT_FOUND`.
  - `GET /api/games` → `{ games: GameDto[] }`.

- [ ] **Step 1: Write the failing offer tests**

`apps/api/tests/offers.test.ts` creates a live `SKIN` offer named “Alpha Blade” in game A, a future `BUNDLE` offer named “Beta Box” in game B, and one expired-window offer outside the requested opening range. Assert:

```ts
const all = await app.inject({ url: '/api/offers' });
expect(all.statusCode).toBe(200);
expect(all.json().offers).toHaveLength(3);
expect(all.json().offers[0].availableUnits).toBe(50);

const filtered = await app.inject({
  url: `/api/offers?search=alpha&gameId=${gameA.id}&category=SKIN` +
       `&opensFrom=${from.toISOString()}&opensTo=${to.toISOString()}&liveOnly=true`,
});
expect(filtered.json().offers.map((o: OfferDto) => o.name)).toEqual(['Alpha Blade']);
expect(filtered.json().offers[0].isLive).toBe(true);

const invalid = await app.inject({ url: '/api/offers?category=NOT_A_CATEGORY' });
expect(invalid.statusCode).toBe(400);
expect(invalid.json().error.code).toBe('INVALID_QUERY');
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -w @dropvault/api -- tests/offers.test.ts`

Expected: FAIL with 404.

- [ ] **Step 3: Implement the repository and routes**

Parse query parameters with `offersQuerySchema`. `OffersService` owns the clock (`now = clock.now()`) and delegates queries to `findOffers` / `findOfferById`; `toOfferDto` maps rows. Search uses case-insensitive `contains` on `name`. Date filters are inclusive (`gte`/`lte`). `liveOnly=true` adds `opensAt <= now`. `availableUnits = Math.max(0, stockUnits - reservedUnits - soldUnits)` and `isLive = opensAt <= now`. Return `400 INVALID_QUERY` for malformed UUIDs, dates, categories or booleans. Routes never import `PrismaClient`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm run test -w @dropvault/api -- tests/offers.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/offers apps/api/src/modules/games apps/api/src/app.ts apps/api/tests/offers.test.ts
git commit -m "feat: add offer list with search, filters and live state"
```

---

### Task 4b: Extract the feature-module architecture

> This task retrofits the repository state after Task 4 into the approved layout in `docs/superpowers/specs/2026-12-11-api-feature-modules-design.md`. Tasks 1, 3 and 4 above show the final module paths; the code currently on disk still uses the pre-refactor paths listed in the Move lines below. This is behavior-preserving: no route, payload, status code or test changes. A from-scratch execution should create files directly in the module layout and skip the `git mv` lines, keeping the import rewrites and the composition-root steps.

**Files:**
- Move: `apps/api/src/{clock,config,db,errors}.ts` → `apps/api/src/core/{clock,config,db,errors}.ts`
- Move: `apps/api/src/auth/hook.ts` → `apps/api/src/plugins/auth.ts`
- Move: `apps/api/src/auth/{service,session}.ts` → `apps/api/src/modules/auth/{auth.service,session}.ts`
- Move: `apps/api/src/routes/auth.ts` → `apps/api/src/modules/auth/auth.routes.ts`
- Create: `apps/api/src/modules/auth/auth.repository.ts`
- Move: `apps/api/src/offers/repository.ts` → `apps/api/src/modules/offers/offers.repository.ts`
- Move: `apps/api/src/offers/routes.ts` → `apps/api/src/modules/offers/offers.routes.ts`
- Create: `apps/api/src/modules/offers/{offers.service,offers.mapper,offers.schemas}.ts`
- Create: `apps/api/src/modules/games/{games.routes,games.repository}.ts`
- Create: `apps/api/src/plugins/error-handler.ts`
- Modify: `apps/api/src/app.ts`, `apps/api/src/server.ts`, `apps/api/src/types/fastify.d.ts`, `apps/api/prisma/seed.ts`

**Interfaces:**
- Consumes: everything from Tasks 1–4.
- Produces:
  - `apps/api/src/core/clock.ts`, `core/config.ts`, `core/db.ts`, `core/errors.ts` with the same exports as the root files they replace.
  - `apps/api/src/plugins/error-handler.ts`: `registerErrorHandler(app: FastifyInstance): void`.
  - `apps/api/src/plugins/auth.ts`: `createRequirePlayer(authService: AuthService)`.
  - `apps/api/src/modules/auth/auth.repository.ts`: `AuthRepository` from Task 3.
  - `apps/api/src/modules/auth/auth.routes.ts`: `registerAuthRoutes(app: FastifyInstance, deps: { authService: AuthService; requirePlayer: ReturnType<typeof createRequirePlayer> }): Promise<void>`.
  - `apps/api/src/modules/offers/offers.service.ts`: `OffersService` and `OfferFilters` from Task 4.
  - `apps/api/src/modules/offers/offers.mapper.ts`: `toOfferDto`.
  - `apps/api/src/modules/offers/offers.schemas.ts`: `offersQuerySchema`, `offerIdSchema`.
  - `apps/api/src/modules/offers/offers.routes.ts`: `registerOfferRoutes(app, { offersService }): Promise<void>`.
  - `apps/api/src/modules/games/games.repository.ts`: `listGames(db: PrismaClient): Promise<GameDto[]>`.
  - `apps/api/src/modules/games/games.routes.ts`: `registerGameRoutes(app, { db }): Promise<void>`.
  - `buildApp({ db, clock?, startSweeper? })` unchanged externally; `app.db` and `app.clock` decorations no longer exist.

- [ ] **Step 1: Record the baseline**

Run: `npm run typecheck -w @dropvault/api && npm run test -w @dropvault/api`
Expected: PASS. Do not start moving files on a red baseline.

- [ ] **Step 2: Move the cross-cutting modules into `core/`**

```bash
mkdir -p apps/api/src/core
git mv apps/api/src/clock.ts apps/api/src/core/clock.ts
git mv apps/api/src/config.ts apps/api/src/core/config.ts
git mv apps/api/src/db.ts apps/api/src/core/db.ts
git mv apps/api/src/errors.ts apps/api/src/core/errors.ts
```

Update every import that reached these files (`../clock` → `../core/clock`, and so on), including `apps/api/prisma/seed.ts` (`../src/config` → `../src/core/config`) and `apps/api/src/types/fastify.d.ts`. `core/db.ts` keeps setting `process.env.DATABASE_URL ??= config.databaseUrl` before constructing `PrismaClient`.

- [ ] **Step 3: Move auth into its module and split the repository**

```bash
mkdir -p apps/api/src/modules/auth apps/api/src/plugins
git mv apps/api/src/auth/service.ts apps/api/src/modules/auth/auth.service.ts
git mv apps/api/src/auth/session.ts apps/api/src/modules/auth/session.ts
git mv apps/api/src/auth/hook.ts apps/api/src/plugins/auth.ts
git mv apps/api/src/routes/auth.ts apps/api/src/modules/auth/auth.routes.ts
```

Add `auth.repository.ts` with the exact methods listed in Task 3's Interfaces. Rewrite `AuthService` to call it: keep bcrypt and token/TTL policy in the service, move every `db.player.*` / `db.session.*` call into the repository. Rewrite the routes to export `registerAuthRoutes(app, { authService, requirePlayer })` and read dependencies from the argument instead of `app.db` / `app.clock`.

- [ ] **Step 4: Split offers and extract games**

```bash
mkdir -p apps/api/src/modules/offers apps/api/src/modules/games
git mv apps/api/src/offers/repository.ts apps/api/src/modules/offers/offers.repository.ts
git mv apps/api/src/offers/routes.ts apps/api/src/modules/offers/offers.routes.ts
```

In `offers.repository.ts`, keep `findOffers(db, filters)` and `findOfferById(db, id)` returning `OfferWithGame` rows; remove the `now` parameter and the DTO mapping. Move `toOfferDto` into `offers.mapper.ts`. Move the `OfferFilters` interface and the `OffersService` class (which calls the clock and composes repository + mapper) into `offers.service.ts`. Move `offersQuerySchema`, `offerIdSchema`, `parseIsoDate` and `invalidQuery` into `offers.schemas.ts`. Move `listGames` to `modules/games/games.repository.ts` and register `GET /api/games` from `games.routes.ts`. Routes export the `register*Routes(app, deps)` signatures above.

- [ ] **Step 5: Rewire `app.ts` as the composition root**

`buildApp` constructs `clock`, `AuthService`, `requirePlayer` and `OffersService`, registers the cookie plugin, the error handler, and each module. Remove `app.decorate('db', ...)` and `app.decorate('clock', ...)`; only `request.player` remains in `types/fastify.d.ts`. Keep `GET /health` and the `AppDeps` contract unchanged.

- [ ] **Step 6: Update `server.ts` imports**

`server.ts` imports `buildApp` from `./app`, `systemClock` from `./core/clock`, `config` from `./core/config`, and `db` from `./core/db`. No behavioral change.

- [ ] **Step 7: Verify and scan for stale imports**

Run: `npm run typecheck -w @dropvault/api && npm run test -w @dropvault/api`
Expected: PASS with no test-file edits.

Run: `rg -n "from '\\.\\./(clock|config|db|errors)'|src/(auth|offers|routes)/|app\\.(db|clock)" apps/api/src apps/api/tests`
Expected: no matches (or only comments explaining the move).

Run: `npm run verify`
Expected: PASS across all workspaces.

- [ ] **Step 8: Commit**

```bash
git add apps/api/src apps/api/prisma/seed.ts CLAUDE.md AGENTS.md
git commit -m "refactor: organize API into feature modules"
```

Also update the architecture map in `CLAUDE.md` and `AGENTS.md` (identical except titles) to the target tree and include them in this commit.

---

### Task 5: Reservation core and the no-oversell proof test

**Files:**
- Create: `apps/api/src/modules/reservations/{reservations.service,reservations.repository,reservations.routes,reservations.schemas}.ts`
- Create: `apps/api/tests/fake-clock.ts`, `apps/api/tests/oversell.test.ts`
- Modify: `apps/api/src/app.ts`, `apps/api/src/core/config.ts`

**Interfaces:**
- Consumes: `Offer`, `Reservation`; `Clock`; `ttlMinutes` from config.
- Produces:
  - `class ReservationRepository { constructor(db: PrismaClient); reserve(input: { playerId: string; offerId: string; quantity: number; ttlMinutes: number; now: Date }): Promise<ReservationWithOffer>; findForPlayer(id: string, playerId: string): Promise<ReservationWithOffer | null>; expireOfferInTx(tx: Prisma.TransactionClient, offerId: string, now: Date): Promise<number> }` where `type ReservationWithOffer = Prisma.ReservationGetPayload<{ include: { offer: { include: { game: true } } } }>`.
  - `class ReservationService { constructor(deps: { db: PrismaClient; clock: Clock; ttlMinutes: number }); reserve(playerId: string, offerId: string, quantity: number): Promise<ReservationDto>; expireOfferInTx(tx: Prisma.TransactionClient, offerId: string, now: Date): Promise<number> }`
  - `registerReservationRoutes(app, { reservationService, requirePlayer })`; `POST /api/reservations` (auth) body `{ offerId, quantity }` → `201 { reservation: ReservationDto }`.
  - `GET /api/reservations/:id` (auth, owner only) → `{ reservation: ReservationDto }` or `404 RESERVATION_NOT_FOUND`.
  - Error codes: `400 INVALID_QUANTITY`, `404 OFFER_NOT_FOUND`, `409 OFFER_NOT_OPEN`, `409 NOT_ENOUGH_STOCK`.
  - `FakeClock` with `set(date: Date)` and `advance(ms: number)`.
  - `tests/helpers.ts`:
    - `createTestContext(opts?: { clock?: Clock; ttlMinutes?: number }): Promise<{ app: FastifyInstance; db: PrismaClient; clock: Clock; reservationService: ReservationService }>`
    - `reserveAs(app, token: string, offerId: string, quantity: number): Promise<ReservationDto>`
  - Task 7 adds `startPayment(app, token, reservationId): Promise<PaymentDto>` to `tests/helpers.ts`.
  - Task 8 adds `postWebhook(app, input): Promise<LightMyRequestResponse>` to `tests/helpers.ts`.

- [ ] **Step 1: Write the failing no-oversell proof test**

`apps/api/tests/oversell.test.ts`:

```ts
it('200 parallel reservations on 20 units produce exactly 20 successes', async () => {
  const offer = await createOffer(db, {
    stockUnits: 20,
    opensAt: new Date(Date.now() - 60_000),
  });
  const players = await Promise.all(
    Array.from({ length: 200 }, (_, i) => createPlayerWithSession(db, `racer-${i}`)),
  );
  const responses = await Promise.all(players.map(({ token }) => app.inject({
    method: 'POST',
    url: '/api/reservations',
    payload: { offerId: offer.id, quantity: 1 },
    cookies: { dv_session: token },
  })));

  expect(responses.filter((r) => r.statusCode === 201)).toHaveLength(20);
  expect(responses.filter((r) => r.statusCode === 409)).toHaveLength(180);
  expect(responses.find((r) => r.statusCode === 409)?.json().error.code)
    .toBe('NOT_ENOUGH_STOCK');

  const fresh = await db.offer.findUniqueOrThrow({ where: { id: offer.id } });
  expect(fresh.reservedUnits).toBe(20);
  expect(fresh.soldUnits).toBe(0);
  expect(fresh.reservedUnits + fresh.soldUnits).toBeLessThanOrEqual(fresh.stockUnits);
  expect(await db.reservation.count({ where: { offerId: offer.id, status: 'ACTIVE' } })).toBe(20);
});
```

Add `"multi-unit reservations are all-or-nothing"`: 2 units available, request 3, expect `409 NOT_ENOUGH_STOCK`, counters unchanged, zero reservations. Add `"rejects reservation before open and quantities outside 1-3"`: future `opensAt` → `409 OFFER_NOT_OPEN`; quantities `0`, `4`, `1.5` → `400 INVALID_QUANTITY`; no counter changes.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run test -w @dropvault/api -- tests/oversell.test.ts`

Expected: FAIL with 404 for the reservation route.

- [ ] **Step 3: Implement the atomic reserve transaction**

`ReservationRepository.reserve` runs `db.$transaction(async (tx) => { ... })` with default `ReadCommitted`. `ReservationService` validates and delegates to it.

1. `await expireOfferInTx(tx, offerId, now)` to release due reservations for this offer. It selects `id, quantity` from `"Reservation"` where `offerId`, `status = 'ACTIVE'`, `expiresAt <= now` with `FOR UPDATE SKIP LOCKED`, then marks each `EXPIRED` and decrements `"Offer"."reservedUnits"` by its quantity.
2. Load the offer; missing → `404 OFFER_NOT_FOUND`; `opensAt > now` → `409 OFFER_NOT_OPEN`.
3. Atomic claim:

```sql
UPDATE "Offer"
SET "reservedUnits" = "reservedUnits" + $quantity
WHERE id = $offerId
  AND "opensAt" <= $now
  AND "reservedUnits" + "soldUnits" + $quantity <= "stockUnits"
RETURNING "reservedUnits"
```

If zero rows are returned, throw `409 NOT_ENOUGH_STOCK`. The database `CHECK` constraint is the second line of defense.
4. Insert the `Reservation` with `expiresAt = now + ttlMinutes * 60_000` and return the mapped DTO including its offer.

Validation happens before the transaction. `findForPlayer` filters by `id` and `playerId` in the same query and returns `404` for non-owners.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm run test -w @dropvault/api -- tests/oversell.test.ts`

Expected: PASS. Run this test five times; the result must be identical every time.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/reservations apps/api/src/app.ts apps/api/src/core/config.ts apps/api/tests/fake-clock.ts apps/api/tests/oversell.test.ts
git commit -m "feat: add race-safe pooled reservations and no-oversell proof"
```

---

### Task 6: Reservation expiry with a controlled clock

**Files:**
- Create: `apps/api/src/modules/reservations/reservations.expiry.ts`
- Create: `apps/api/tests/expiry.test.ts`
- Modify: `apps/api/src/modules/reservations/{reservations.service,reservations.repository}.ts`, `apps/api/src/modules/offers/offers.service.ts`, `apps/api/src/app.ts`, `apps/api/src/server.ts`

**Interfaces:**
- Consumes: `ReservationService`, `OffersService`, `Clock`, Fastify logger.
- Produces:
  - `ReservationService.expireDue(limit = 100): Promise<number>` delegating to `ReservationRepository.expireDue(limit = 100): Promise<number>`.
  - `startExpirySweeper(opts: { service: ReservationService; intervalMs: number; logger: FastifyBaseLogger }): NodeJS.Timeout` in `reservations.expiry.ts`.
  - `OffersService` constructor deps gain `expireDue: () => Promise<number>`; `list` and `getById` call it before reading, so expiry is visible without waiting for the sweeper.
  - `server.ts` starts the sweeper unless `startSweeper === false` or `NODE_ENV === 'test'`.

- [ ] **Step 1: Write the failing expiry tests**

`apps/api/tests/expiry.test.ts` uses `createTestContext` with `FakeClock`, so `app`, `db`, `clock` and `service` (the `ReservationService`) come from the same context. Set `T0 = 2026-12-10T12:00:00Z` and a 5-minute TTL:

```ts
it('expires an unpaid reservation and returns its units without waiting', async () => {
  const offer = await createOffer(db, { stockUnits: 5, opensAt: new Date(T0.getTime() - 60_000) });
  const reservation = await reserveAs(app, playerToken, offer.id, 2); // 201

  clock.advance(5 * 60_000 + 1);
  const offers = await app.inject({ url: '/api/offers' });
  expect(offers.json().offers[0].availableUnits).toBe(5);

  const row = await db.reservation.findUniqueOrThrow({ where: { id: reservation.id } });
  expect(row.status).toBe('EXPIRED');
  const fresh = await db.offer.findUniqueOrThrow({ where: { id: offer.id } });
  expect(fresh.reservedUnits).toBe(0);
  expect(fresh.soldUnits).toBe(0);
  expect(await service.expireDue()).toBe(0); // idempotent
});

it('cannot extend a reservation', async () => {
  const reservation = await reserveAs(app, playerToken, offer.id, 1);
  const first = await app.inject({ url: `/api/reservations/${reservation.id}`, cookies: { dv_session: playerToken } });
  const second = await app.inject({ url: `/api/reservations/${reservation.id}`, cookies: { dv_session: playerToken } });
  expect(second.json().reservation.expiresAt).toBe(first.json().reservation.expiresAt);
  const patch = await app.inject({ method: 'PATCH', url: `/api/reservations/${reservation.id}`, cookies: { dv_session: playerToken } });
  expect(patch.statusCode).toBe(404);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run test -w @dropvault/api -- tests/expiry.test.ts`

Expected: FAIL because `expireDue` does not exist and the offer still shows 3 available.

- [ ] **Step 3: Implement lazy expiry and the sweeper**

`ReservationService.expireDue` delegates to `ReservationRepository.expireDue`, which runs in a transaction: select due `ACTIVE` reservation ids/quantities with `FOR UPDATE SKIP LOCKED` ordered by `expiresAt`, limit `limit`; for each mark `EXPIRED` and decrement the offer’s `reservedUnits` by its quantity. `app.ts` passes `() => reservationService.expireDue()` into `OffersService`, so every offer read expires due holds first, and payment start (Task 7) calls it too. `startExpirySweeper` calls `expireDue` on an interval, catches and logs errors, and returns the interval handle. `server.ts` clears the interval on shutdown.

Do not decrement below zero: if a reservation was concurrently confirmed, its status is no longer `ACTIVE` and it is not selected. The `CHECK` constraint remains the final guard.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm run test -w @dropvault/api -- tests/expiry.test.ts`

Expected: PASS, with no real waiting.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/reservations apps/api/src/modules/offers/offers.service.ts apps/api/src/app.ts apps/api/src/server.ts apps/api/tests/expiry.test.ts
git commit -m "feat: expire reservations with lazy reads and a sweeper"
```

---

### Task 7: Payment start and the mock payment provider

**Files:**
- Create: `apps/api/src/modules/payments/{payments.service,payments.repository,payments.routes,payments.public,payments.schemas}.ts`
- Create: `apps/mock-pay/src/{app,server}.ts`, `apps/mock-pay/test/app.test.ts`
- Create: `apps/api/tests/payments.test.ts`
- Modify: `apps/api/src/app.ts`, `apps/api/src/core/config.ts`

**Interfaces:**
- Consumes: `Payment`, `Reservation`, `Offer`; `ReservationService`; `Clock`; `MOCK_PROVIDER_URL`.
- Produces:
  - `class PaymentRepository { constructor(db: PrismaClient); findReservationForPlayer(reservationId: string, playerId: string): Promise<(Reservation & { offer: Offer }) | null>; findPaymentByReservationId(reservationId: string): Promise<Payment | null>; createPayment(input: { reservationId: string; playerId: string; amountCents: number; currency: string; providerToken: string }): Promise<Payment>; findPublicById(paymentId: string): Promise<(Payment & { reservation: Reservation & { offer: Offer } }) | null>; findStatusForPlayer(paymentId: string, playerId: string): Promise<(Payment & { order: Order | null }) | null> }`
  - `class PaymentService { constructor(deps: { db: PrismaClient; clock: Clock; reservationService: ReservationService; providerBaseUrl: string }); start(playerId: string, reservationId: string): Promise<PaymentDto>; getPublic(paymentId: string, token: string): Promise<PublicPaymentDto>; status(playerId: string, paymentId: string): Promise<PaymentStatusDto> }`
  - `registerPaymentRoutes(app, { paymentService, requirePlayer })`: `POST /api/reservations/:id/payment` (auth, owner) → `201 { payment: PaymentDto }`; `payUrl = ${providerBaseUrl}/pay/${payment.id}?token=${providerToken}`; non-owner → `404 RESERVATION_NOT_FOUND`; and `GET /api/payments/:id/status` (auth, owner) → `{ payment: PaymentStatusDto }`.
  - `registerPublicPaymentRoutes(app, { paymentService })`: `GET /api/public/payments/:id?token=...` → `{ payment: PublicPaymentDto }`; wrong token → `404 PAYMENT_NOT_FOUND`.
  - `webhookSchema` in `payments.schemas.ts` (re-exported or colocated with the shared schema).
  - `buildProviderApp(deps: { apiUrl: string; webUrl: string; fetchImpl?: typeof fetch }): Express` with `GET /pay/:paymentId`, `POST /pay/:paymentId`, `POST /pay/:paymentId/retry`, and `GET /health`.
  - `tests/helpers.ts` adds `startPayment(app, token, reservationId): Promise<PaymentDto>` and `tokenFromPayUrl(payUrl: string): string`.

- [ ] **Step 1: Write the failing payment tests**

`apps/api/tests/payments.test.ts`:

```ts
it('starts a payment for the reservation owner', async () => {
  const reservation = await reserveAs(app, playerToken, offer.id, 2); // priceCents 1000
  const res = await app.inject({
    method: 'POST', url: `/api/reservations/${reservation.id}/payment`, cookies: { dv_session: playerToken },
  });
  expect(res.statusCode).toBe(201);
  expect(res.json().payment.amountCents).toBe(2000);
  expect(res.json().payment.status).toBe('PENDING');
  expect(res.json().payment.payUrl).toContain(`/pay/${res.json().payment.id}?token=`);
  const publicRes = await app.inject({
    url: `/api/public/payments/${res.json().payment.id}?token=${tokenFromPayUrl(res.json().payment.payUrl)}`,
  });
  expect(publicRes.json().payment.offerName).toBe(offer.name);
  expect(publicRes.json().payment.quantity).toBe(2);
});

it('rejects payment start for another player or an expired reservation', async () => {
  // non-owner -> 404 RESERVATION_NOT_FOUND; after clock advance + expireDue -> 409 RESERVATION_EXPIRED
});
```

`apps/mock-pay/test/app.test.ts` stubs `fetchImpl`, posts `outcome=succeed` to `/pay/pay_1`, expects a `302` redirect to `${webUrl}/checkout/result?paymentId=pay_1`, and asserts the captured webhook call is `${apiUrl}/webhooks/payments` with JSON containing `paymentId: 'pay_1'` and `type: 'payment.succeeded'`.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run test -w @dropvault/api -- tests/payments.test.ts` and `npm run test -w @dropvault/mock-pay`

Expected: FAIL with 404 / missing module.

- [ ] **Step 3: Implement payment start and the public endpoint**

`PaymentService.start` checks ownership through `PaymentRepository.findReservationForPlayer` (otherwise `404 RESERVATION_NOT_FOUND`), calls `reservationService.expireDue()`, then rejects missing/expired reservations with `409 RESERVATION_EXPIRED`. Reuse an existing `PENDING` payment (one payment per reservation); if a non-pending payment exists, return `409 PAYMENT_NOT_PENDING`. Create `providerToken` with 24 random bytes base64url and amount `priceCents * quantity`. All Prisma reads and writes go through `PaymentRepository`.

`getPublic` compares the token in constant time after a length check (`crypto.timingSafeEqual`), includes the offer name and reservation expiry, and returns `404` on any mismatch. `status` filters by `id` and `playerId`, includes the order, and returns `orderId` when confirmed.

- [ ] **Step 4: Implement the mock provider**

The provider is a separate Express app. `GET /pay/:paymentId` fetches `${apiUrl}/api/public/payments/:id?token=...`, renders a plain HTML page showing offer, quantity, amount and expiry, with form buttons `Succeed` and `Fail`. `POST /pay/:paymentId` accepts `outcome=succeed|fail`, generates a UUID event id once per payment, stores it in an in-memory `Map`, posts the webhook body `{ eventId, paymentId, type, occurredAt }`, and redirects the browser to `${webUrl}/checkout/result?paymentId=...`. `POST /pay/:paymentId/retry` re-sends the stored event id to demonstrate duplicate delivery. HTML-escape every interpolated value.

`server.ts` reads `PORT` (default 4001), `API_URL` (default `http://localhost:4000`), and `WEB_URL` (default `http://localhost:5173`), and starts `buildProviderApp`.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npm run test -w @dropvault/api -- tests/payments.test.ts` and `npm run test -w @dropvault/mock-pay`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/payments apps/api/src/app.ts apps/api/src/core/config.ts apps/api/tests/payments.test.ts apps/mock-pay
git commit -m "feat: start payments and add the mock provider pay page"
```

---

### Task 8: Idempotent webhook confirmation, duplicate and late success

**Files:**
- Create: `apps/api/src/modules/payments/payments.webhook.ts`
- Create: `apps/api/tests/webhook.test.ts`
- Modify: `apps/api/src/modules/payments/{payments.service,payments.repository,payments.routes}.ts`, `apps/api/src/app.ts`

**Interfaces:**
- Consumes: `PaymentEvent`, `Payment`, `Reservation`, `Order`; `ReservationService`; `Clock`.
- Produces:
  - `type WebhookOutcome = 'CONFIRMED' | 'FAILED' | 'DUPLICATE' | 'LATE_SUCCEEDED' | 'ALREADY_CONFIRMED'` in `payments.service.ts`.
  - `PaymentRepository.handleWebhook(input: { eventId: string; paymentId: string; type: 'payment.succeeded' | 'payment.failed'; occurredAt: string; now: Date }): Promise<WebhookOutcome>` owns the single `db.$transaction`; import `WebhookOutcome` with `import type` from `payments.service.ts` to keep the dependency type-only.
  - `PaymentService.handleWebhook(input: { eventId: string; paymentId: string; type: 'payment.succeeded' | 'payment.failed'; occurredAt: string }): Promise<WebhookOutcome>` delegates with `clock.now()`.
  - `registerWebhookRoutes(app, { paymentService })` in `payments.webhook.ts`: `POST /webhooks/payments` → `200 { received: true, outcome }`; invalid body `400 INVALID_WEBHOOK`; unknown payment `404 PAYMENT_NOT_FOUND`.
  - Duplicate provider event ids return `200 DUPLICATE`; a different event id for an already-confirmed payment returns `200 ALREADY_CONFIRMED`.

- [ ] **Step 1: Write the failing webhook tests**

`apps/api/tests/webhook.test.ts` uses `createTestContext` (so `app`, `db`, `clock`, `service` are shared) and the `startPayment`/`postWebhook` helpers:

```ts
it('a succeeded webhook confirms exactly one order', async () => {
  const reservation = await reserveAs(app, playerToken, offer.id, 2);
  const payment = await startPayment(app, playerToken, reservation.id);
  const res = await postWebhook(app, { eventId: 'evt-1', paymentId: payment.id, type: 'payment.succeeded' });
  expect(res.statusCode).toBe(200);
  expect(res.json().outcome).toBe('CONFIRMED');
  expect(await db.order.count({ where: { reservationId: reservation.id } })).toBe(1);
  const fresh = await db.offer.findUniqueOrThrow({ where: { id: offer.id } });
  expect(fresh.soldUnits).toBe(2);
  expect(fresh.reservedUnits).toBe(0);
});

it('a duplicate succeeded webhook creates exactly one order', async () => {
  const reservation = await reserveAs(app, playerToken, offer.id, 1);
  const payment = await startPayment(app, playerToken, reservation.id);
  expect((await postWebhook(app, { eventId: 'evt-1', paymentId: payment.id, type: 'payment.succeeded' })).json().outcome).toBe('CONFIRMED');
  expect((await postWebhook(app, { eventId: 'evt-1', paymentId: payment.id, type: 'payment.succeeded' })).json().outcome).toBe('DUPLICATE');
  expect(await db.order.count()).toBe(1);
  expect((await postWebhook(app, { eventId: 'evt-2', paymentId: payment.id, type: 'payment.succeeded' })).json().outcome).toBe('ALREADY_CONFIRMED');
  expect(await db.order.count()).toBe(1);
});

it('a late succeeded webhook does not take units from a resale', async () => {
  const first = await reserveAs(app, playerToken, offer.id, 2);
  const firstPayment = await startPayment(app, playerToken, first.id);
  clock.advance(5 * 60_000 + 1);
  await service.expireDue();
  const second = await reserveAs(app, otherToken, offer.id, 2); // resold
  const res = await postWebhook(app, { eventId: 'evt-late', paymentId: firstPayment.id, type: 'payment.succeeded' });
  expect(res.json().outcome).toBe('LATE_SUCCEEDED');
  expect(await db.order.count({ where: { reservationId: first.id } })).toBe(0);
  expect((await db.reservation.findUniqueOrThrow({ where: { id: second.id } })).status).toBe('ACTIVE');
  const fresh = await db.offer.findUniqueOrThrow({ where: { id: offer.id } });
  expect(fresh.soldUnits).toBe(0);
  expect(fresh.reservedUnits).toBe(2);
});

it('a failed webhook releases the reservation immediately', async () => {
  // reserve 1, pay, post type payment.failed
  // expect reservation EXPIRED, offer reservedUnits 0, payment FAILED, order count 0
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run test -w @dropvault/api -- tests/webhook.test.ts`

Expected: FAIL with 404 for `/webhooks/payments`.

- [ ] **Step 3: Implement the webhook transaction**

Inside one `db.$transaction` in `PaymentRepository.handleWebhook`:

1. Insert `PaymentEvent` with `providerEventId = eventId`; a unique violation (`P2002`) means duplicate → return `DUPLICATE`.
2. Load the payment with its reservation. Missing → `404 PAYMENT_NOT_FOUND`.
3. Lock the reservation row with `SELECT ... FOR UPDATE`.
4. If `status === 'CONFIRMED'`, return `ALREADY_CONFIRMED` (no state change).
5. If `status === 'EXPIRED'` or (`ACTIVE` and `expiresAt <= now`), mark the reservation `EXPIRED` and return its units if it was still `ACTIVE`; set payment `LATE_SUCCEEDED` for a success event or `FAILED` for a failure event; return `LATE_SUCCEEDED` or `FAILED`. Never create an order.
6. If `type === 'payment.failed'`, mark the reservation `EXPIRED`, decrement `reservedUnits`, set payment `FAILED`, return `FAILED`.
7. Otherwise confirm: update the offer with `soldUnits = soldUnits + quantity` and `reservedUnits = reservedUnits - quantity` (guard `reservedUnits >= quantity`), create the `Order` with the unique `reservationId`, set the reservation `CONFIRMED` and `confirmedAt`, set the payment `SUCCEEDED`, return `CONFIRMED`.

Store the raw payload including `occurredAt` in `PaymentEvent.payload`. Map unknown Prisma errors to `500` and log them. `registerWebhookRoutes` validates with `webhookSchema` and never applies `requirePlayer`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm run test -w @dropvault/api -- tests/webhook.test.ts`

Expected: PASS. Run the file five times; results must be identical.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/payments apps/api/src/app.ts apps/api/tests/webhook.test.ts
git commit -m "feat: confirm orders from an idempotent payment webhook"
```

---

### Task 9: Purchases API and cross-player authorization

**Files:**
- Create: `apps/api/src/modules/purchases/{purchases.routes,purchases.service,purchases.repository,purchases.mapper}.ts`
- Create: `apps/api/tests/purchases.test.ts`
- Modify: `apps/api/src/app.ts`, `apps/api/src/modules/payments/payments.routes.ts`, `apps/api/src/modules/reservations/reservations.routes.ts` if ownership checks need tightening

**Interfaces:**
- Consumes: `Order`, `Offer`, `Game`; `requirePlayer`.
- Produces:
  - `class PurchasesService { constructor(deps: { db: PrismaClient }); list(playerId: string): Promise<OrderDto[]> }`
  - `findPurchasesByPlayer(db: PrismaClient, playerId: string): Promise<OrderWithOfferGame[]>` in `purchases.repository.ts`, where `type OrderWithOfferGame = Prisma.OrderGetPayload<{ include: { offer: { include: { game: true } } } }>`.
  - `toOrderDto(order: OrderWithOfferGame): OrderDto` in `purchases.mapper.ts`.
  - `registerPurchaseRoutes(app, { purchasesService, requirePlayer })`: `GET /api/purchases` (auth) → `{ orders: OrderDto[] }` newest first.
  - Ownership rule: every reservation/payment route filters by `playerId`; non-owner returns `404`.

- [ ] **Step 1: Write the failing purchases tests**

`apps/api/tests/purchases.test.ts` creates two players, confirms one order for each through the webhook, then:

```ts
const mine = await app.inject({ url: '/api/purchases', cookies: { dv_session: aliceToken } });
expect(mine.statusCode).toBe(200);
expect(mine.json().orders).toHaveLength(1);
expect(mine.json().orders[0]).toMatchObject({
  quantity: 1,
  status: 'CONFIRMED',
  offer: { name: aliceOffer.name, gameName: aliceGame.name },
});

const otherReservation = await app.inject({
  url: `/api/reservations/${bobReservation.id}`, cookies: { dv_session: aliceToken },
});
const otherPayment = await app.inject({
  url: `/api/payments/${bobPayment.id}/status`, cookies: { dv_session: aliceToken },
});
expect(otherReservation.statusCode).toBe(404);
expect(otherPayment.statusCode).toBe(404);
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -w @dropvault/api -- tests/purchases.test.ts`

Expected: FAIL with 404 for `/api/purchases`.

- [ ] **Step 3: Implement purchases and tighten ownership**

`findPurchasesByPlayer` queries orders by `playerId`, includes `offer` and `game`, and orders by `createdAt desc`; `PurchasesService` maps them with `toOrderDto`. Ensure `GET /api/reservations/:id`, `POST /api/reservations/:id/payment`, and `GET /api/payments/:id/status` all include `playerId` in the lookup and return `404` for a mismatch.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm run test -w @dropvault/api -- tests/purchases.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/purchases apps/api/src/modules/payments/payments.routes.ts apps/api/src/modules/reservations/reservations.routes.ts apps/api/src/app.ts apps/api/tests/purchases.test.ts
git commit -m "feat: list purchases and enforce per-player server authorization"
```

---

### Task 10: Web app shell, login and protected routes

**Files:**
- Create: `apps/web/src/{main.tsx,routes.tsx,App.tsx,styles.css}`
- Create: `apps/web/src/api/client.ts`, `apps/web/src/auth/AuthProvider.tsx`, `apps/web/src/components/RequireAuth.tsx`, `apps/web/src/pages/{LoginPage,OffersPage,PurchasesPage}.tsx`
- Create: `apps/web/src/test/setup.ts`, `apps/web/src/test/render.tsx`, `apps/web/src/routes.test.tsx`
- Modify: `apps/web/vite.config.ts`

**Interfaces:**
- Consumes: API routes from Tasks 3–9; shared DTOs.
- Produces:
  - `const routes: RouteObject[]` with `/login`, `/offers`, `/purchases`, `/checkout/result`, and a catch-all redirect to `/offers`.
  - `AuthProvider` / `useAuth()` → `{ player: PlayerDto | null; loading: boolean; login(username, password): Promise<void>; logout(): Promise<void> }`
  - `api` object: `me()`, `login()`, `logout()`, `games()`, `offers(filters)`, `reserve(offerId, quantity)`, `startPayment(reservationId)`, `paymentStatus(paymentId)`, `purchases()`.
  - `RequestError` with `status` and `code`.

- [ ] **Step 1: Write the failing route tests**

`apps/web/src/routes.test.tsx` stubs `fetch`:

```tsx
it('redirects an unauthenticated visitor to login', async () => {
  mockFetch({ '/api/auth/me': [401, { error: { code: 'UNAUTHENTICATED', message: 'x' } }] });
  renderRouter(['/purchases']);
  expect(await screen.findByRole('heading', { name: /sign in/i })).toBeInTheDocument();
});

it('logs in and lands on the offers page', async () => {
  mockFetch({
    '/api/auth/me': [401, { error: { code: 'UNAUTHENTICATED', message: 'x' } }],
    '/api/auth/login': [200, { player: { id: 'p1', username: 'player1' } }],
    '/api/offers': [200, { offers: [] }],
  });
  renderRouter(['/login']);
  await userEvent.type(screen.getByLabelText(/username/i), 'player1');
  await userEvent.type(screen.getByLabelText(/password/i), 'dropvault123');
  await userEvent.click(screen.getByRole('button', { name: /sign in/i }));
  expect(await screen.findByRole('heading', { name: /offers/i })).toBeInTheDocument();
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run test -w @dropvault/web`

Expected: FAIL because the routes/components do not exist.

- [ ] **Step 3: Implement the API client and auth provider**

`request<T>` uses `fetch(path, { credentials: 'same-origin', headers: { 'content-type': 'application/json' }, ...init })`; on non-2xx it parses `{ error }` and throws `RequestError(status, code, message)`. `AuthProvider` calls `me()` on mount; a 401 means signed out. `login()` posts credentials, sets the player, and calls `navigate('/offers')` from the login page. `logout()` posts `/api/auth/logout` and clears the player. `RequireAuth` renders a small loading state until `me()` resolves, then redirects to `/login` when signed out.

`vite.config.ts` proxies `/api` and `/health` to `http://localhost:4000` and sets the test config: `environment: 'jsdom'`, `globals: true`, `setupFiles: './src/test/setup.ts'`, `css: false`.

`LoginPage` shows the two demo logins (`player1` / `player2`, password `dropvault123`) and a form. `OffersPage` and `PurchasesPage` are placeholders until Tasks 11 and 13.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm run test -w @dropvault/web`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat: add web app shell, login and protected routes"
```

---

### Task 11: Offers UI with filters and countdowns

**Files:**
- Create: `apps/web/src/components/{OfferCard,OfferFilters,Countdown}.tsx`, `apps/web/src/lib/time.ts`, `apps/web/src/offers.test.tsx`
- Modify: `apps/web/src/pages/OffersPage.tsx`

**Interfaces:**
- Consumes: `api.offers(filters)`, `OfferDto`, `GameDto`; `useSearchParams`.
- Produces:
  - `formatDuration(ms: number): string` → `"HH:MM:SS"`.
  - `<Countdown targetIso={string} prefix?: string />` updates once per second and renders `"Opens in HH:MM:SS"`.
  - `<OfferFilters value={OfferFiltersState} onChange={...} games={GameDto[]} />`.
  - `<OfferCard offer={OfferDto} onReserve={(offer) => void} />`; reserve is disabled when `!isLive` or `availableUnits === 0`.
  - `interface OfferFiltersState { search: string; gameId: string; category: OfferCategory | ''; opensFrom: string; opensTo: string; liveOnly: boolean }`
  - `OffersPage` keeps `search`, `gameId`, `category`, `opensFrom`, `opensTo`, `liveOnly` in the URL query string and debounces search by 300 ms.

- [ ] **Step 1: Write the failing offers UI tests**

`apps/web/src/offers.test.tsx`:

```tsx
it('renders filters, live stock and an upcoming countdown', async () => {
  mockFetch({
    '/api/auth/me': [200, { player: { id: 'p1', username: 'player1' } }],
    '/api/games': [200, { games: [{ id: 'g1', slug: 'nova-strike', name: 'Nova Strike' }] }],
    '/api/offers': [200, { offers: [
      liveOffer({ id: 'o1', name: 'Alpha Blade', availableUnits: 7, isLive: true }),
      upcomingOffer({ id: 'o2', name: 'Beta Box', opensAt: new Date(Date.now() + 61_000).toISOString() }),
    ] }],
  });
  renderRouter(['/offers']);
  expect(await screen.findByText('Alpha Blade')).toBeInTheDocument();
  expect(screen.getByText(/7 left/)).toBeInTheDocument();
  expect(screen.getByText(/opens in 00:01:0/i)).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: /reserve/i })[1]).toBeDisabled();
});

it('writes search and filters to the URL query', async () => {
  // type "alpha", choose game and category, tick liveOnly, set date inputs
  // assert the last /api/offers request contains search=alpha, gameId=g1,
  // category=SKIN, opensFrom=..., opensTo=..., liveOnly=true
});
```

Also unit-test `formatDuration(0) === '00:00:00'` and `formatDuration(3_661_000) === '01:01:01'`.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run test -w @dropvault/web -- src/offers.test.tsx`

Expected: FAIL because the components do not exist.

- [ ] **Step 3: Implement the offers UI**

Use TanStack Query with `queryKey: ['offers', filters]`. Render a search input, game select, category select, two native `datetime-local` inputs, and a “Live only” checkbox. Use `useSearchParams` as the source of truth. Offer cards show name, game, category, price (`Intl.NumberFormat` USD), stock (`${availableUnits} left`), opening time, a countdown for upcoming drops, and a Reserve button. Plain CSS grid; no UI library.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm run test -w @dropvault/web -- src/offers.test.tsx`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components apps/web/src/lib/time.ts apps/web/src/pages/OffersPage.tsx apps/web/src/offers.test.tsx
git commit -m "feat: add offer search, filters, stock and countdown UI"
```

---

### Task 12: Reservation dialog, payment redirect and result polling

**Files:**
- Create: `apps/web/src/components/ReserveDialog.tsx`, `apps/web/src/pages/CheckoutResultPage.tsx`, `apps/web/src/lib/navigation.ts`, `apps/web/src/checkout.test.tsx`
- Modify: `apps/web/src/pages/OffersPage.tsx`, `apps/web/src/routes.tsx`

**Interfaces:**
- Consumes: `api.reserve`, `api.startPayment`, `api.paymentStatus`, `ReservationDto`.
- Produces:
  - `ReserveDialog` props `{ offer: OfferDto; onClose(): void }`; quantity select 1–3; total price; after reservation shows `expiresAt` countdown and a “Pay now” button.
  - `navigateToExternal(url: string): void` (the only place that calls `window.location.assign`).
  - `CheckoutResultPage` reads `paymentId` from the query, polls `api.paymentStatus` every 1 s while `PENDING`, and shows confirmed/failed/late states.

- [ ] **Step 1: Write the failing checkout tests**

`apps/web/src/checkout.test.tsx`:

```tsx
it('reserves 1-3 units and navigates to the mock pay page', async () => {
  mockFetch({
    '/api/auth/me': [200, { player: { id: 'p1', username: 'player1' } }],
    '/api/offers': [200, { offers: [liveOffer({ priceCents: 1000, availableUnits: 5 })] }],
    '/api/reservations': [201, { reservation: reservation({ quantity: 2, expiresAt: inFiveMinutes() }) }],
    '/api/reservations/r1/payment': [201, { payment: { id: 'pay1', payUrl: 'http://localhost:4001/pay/pay1?token=t' } }],
  });
  renderRouter(['/offers']);
  await userEvent.click(await screen.findByRole('button', { name: /reserve/i }));
  await userEvent.selectOptions(screen.getByLabelText(/quantity/i), '2');
  expect(screen.getByText(/2,000|\\$20/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: /reserve/i }));
  expect(await screen.findByText(/expires in/i)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: /pay now/i }));
  await waitFor(() => expect(navigateToExternal).toHaveBeenCalledWith('http://localhost:4001/pay/pay1?token=t'));
});

it('shows an all-or-nothing error when stock ran out', async () => {
  // POST /api/reservations -> 409 { error: { code: 'NOT_ENOUGH_STOCK' } }
  // assert the dialog shows "Not enough units" and no reservation countdown
});

it('polls payment status until the webhook confirms the order', async () => {
  // paymentStatus returns PENDING then SUCCEEDED with orderId 'ord1'
  // advance fake timers by 1000ms, assert "Order confirmed" and the order id
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run test -w @dropvault/web -- src/checkout.test.tsx`

Expected: FAIL.

- [ ] **Step 3: Implement reservation and checkout UI**

`ReserveDialog` validates 1–3 locally and sends `quantity` as an integer. On `409 NOT_ENOUGH_STOCK`, show “Not enough units — try a smaller quantity,” refresh the offers query, and keep the dialog open. On success, show the reservation id, `expiresAt` countdown, and Pay now. Pay now calls `startPayment`; on success call `navigateToExternal(payment.payUrl)`. On `409 RESERVATION_EXPIRED`, show an expired message and close after refresh.

`CheckoutResultPage` uses `useQuery({ queryKey: ['payment', paymentId], queryFn: () => api.paymentStatus(paymentId), refetchInterval: (query) => query.state.data?.status === 'PENDING' ? 1000 : false })`. Map `SUCCEEDED` to “Order confirmed” plus the order id; `FAILED` to “Payment failed”; `LATE_SUCCEEDED` to “Payment arrived after the reservation expired — contact support for a refund.” Do not treat the redirect itself as confirmation.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm run test -w @dropvault/web -- src/checkout.test.tsx`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/ReserveDialog.tsx apps/web/src/pages apps/web/src/lib/navigation.ts apps/web/src/routes.tsx apps/web/src/checkout.test.tsx
git commit -m "feat: add reservation countdown, payment redirect and result polling"
```

---

### Task 13: My purchases UI

**Files:**
- Create: `apps/web/src/purchases.test.tsx`
- Modify: `apps/web/src/pages/PurchasesPage.tsx`

**Interfaces:**
- Consumes: `api.purchases()` → `{ orders: OrderDto[] }`.
- Produces: `formatPurchaseTime(iso: string): string` using `Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })`; `PurchasesPage` table/cards with offer, game, quantity, amount, status, and purchase time; empty state “No purchases yet.”

- [ ] **Step 1: Write the failing purchases UI tests**

```tsx
it('renders purchases with offer, quantity, time and status', async () => {
  mockFetch({
    '/api/auth/me': [200, { player: { id: 'p1', username: 'player1' } }],
    '/api/purchases': [200, { orders: [order({
      offer: { id: 'o1', name: 'Alpha Blade', gameName: 'Nova Strike' },
      quantity: 2, amountCents: 2000, status: 'CONFIRMED',
      createdAt: '2026-12-10T12:00:00.000Z',
    })] }],
  });
  renderRouter(['/purchases']);
  expect(await screen.findByText('Alpha Blade')).toBeInTheDocument();
  expect(screen.getByText('2')).toBeInTheDocument();
  expect(screen.getByText(/confirmed/i)).toBeInTheDocument();
  expect(screen.getByText(/dec 10, 2026/i)).toBeInTheDocument();
});

it('shows an empty state', async () => {
  // /api/purchases -> { orders: [] }
  // assert "No purchases yet."
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run test -w @dropvault/web -- src/purchases.test.tsx`

Expected: FAIL.

- [ ] **Step 3: Implement the page**

Fetch with TanStack Query; format price with `Intl.NumberFormat`, time with `formatPurchaseTime` (UTC, `en-US`, so the test is locale-stable). Render a responsive table; on narrow screens cards are acceptable but not required.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm run test -w @dropvault/web -- src/purchases.test.tsx`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/pages/PurchasesPage.tsx apps/web/src/purchases.test.tsx
git commit -m "feat: add My purchases page"
```

---

### Task 14: Documentation, clean-start verification and final commit

**Files:**
- Create: `README.md`, `DECISIONS.md`
- Modify: `AI_LOG.md`, `CLAUDE.md`, `AGENTS.md`
- Modify: root `package.json` only if `verify` needs a missing script

**Interfaces:**
- Consumes: everything.
- Produces: the submission package.

- [ ] **Step 1: Write `README.md`**

Include:

- What it is, the stack, and the architecture in 3–5 sentences.
- Quick start, exactly 3 commands:

```bash
docker compose up -d --wait
npm install
npm run dev
```

`npm run dev` runs migrations and the idempotent seed before starting API (4000), web (5173) and mock provider (4001). Note that the first seed creates a drop opening 2 minutes later. If the `dropvault_test` database is missing on an existing Docker volume, reset it once with `docker compose down -v && docker compose up -d --wait`.
- Test logins: `player1` / `dropvault123`, `player2` / `dropvault123`.
- How to run tests: `npm test`, `npm run verify`.
- Demo script: log in, filter, reserve, pay, duplicate webhook, see My purchases.
- What was cut: list the optional section 6 items that are not implemented. Be exact.
- Local demo credentials are not secrets.

- [ ] **Step 2: Write `DECISIONS.md`**

Three short entries, each with options, choice and trade-off:

1. **Inventory and concurrency:** chose atomic conditional `UPDATE` plus `CHECK` constraints over row locks, optimistic versions or Redis. Trade-off: single-row contention on a hot drop; acceptable at this scale.
2. **Reservation expiry:** chose database state + lazy expiry on reads/writes + periodic sweeper over TTL keys or a queue. Trade-off: cleanup can lag by up to the sweep interval; reads do a little extra work.
3. **Webhooks:** chose unique `PaymentEvent.providerEventId`, reservation row lock, and unique `Order.reservationId`. A late success records `LATE_SUCCEEDED`, creates no order, and never touches the resold units; a real system would trigger a refund. Trade-off: no automatic refund path.
4. **AI workflow:** how Claude Code was set up (CLAUDE.md, plan, tests first, small diffs), and one real example where Claude was wrong and how it was caught. Do not invent this; use the actual session.

- [ ] **Step 3: Write `AI_LOG.md`, `CLAUDE.md` and `AGENTS.md`**

`AI_LOG.md`: the main prompts word for word, in order, including the prompt that produced this plan and any corrections. State which tool produced each artifact. If Claude Code was not used for a step, say so.

`CLAUDE.md` and `AGENTS.md`: project map, commands, invariants (`sold + reserved <= stock`, webhook-only confirmation, server-side ownership), test rules (never sleep, use `FakeClock`, run the two proof tests), style rules (TypeScript strict, Zod at boundaries, no `any`), and the definition of done (`npm run verify`). Keep the two files identical except for their titles, and update both whenever this task changes any of that guidance.

- [ ] **Step 4: Run the full clean-start verification**

```bash
docker compose down -v
docker compose up -d --wait
npm install
npm run db:setup
npm test
npm run typecheck
npm run build
```

Expected: database healthy, migration and seed succeed, all API/mock-pay/web tests pass, typecheck and build pass. Then run `npm run dev` and manually verify: login, filter, reserve, pay succeed, duplicate webhook, My purchases. Run `npm test` a second time to prove the proof tests are deterministic.

- [ ] **Step 5: Commit**

```bash
git add README.md DECISIONS.md AI_LOG.md CLAUDE.md AGENTS.md package.json package-lock.json
git commit -m "docs: add README, decisions, AI log and agent guidance"
```

Do not squash. The history should show one commit per task.

---

## Optional Backlog (only after `npm run verify` is green)

Do not start these before the core and both proof tests pass. If time runs out, list them under “What I cut” in the README.

- **QR receipt:** add `qrcode` to the web app and render the order id on a receipt route.
- **Live stock:** add `GET /api/offers/stream` (SSE) or poll every 3 s; invalidate the `['offers']` query.
- **Per-player limit:** count the player’s `ACTIVE + CONFIRMED` units for the offer inside the reserve transaction and reject with `409 PURCHASE_LIMIT_REACHED`.
- **Webhook signature:** HMAC-SHA256 over the raw body with `X-DropVault-Signature`, verified with `timingSafeEqual`; update the mock provider to sign.
- **Admin page:** minimal `/admin` create-drop and list-orders page behind a seeded admin flag; do not add registration.
- **Caching note:** add a short `DECISIONS.md` paragraph: cache offer metadata and game lists, never cache stock, reservation state, payment status, or authorization results during a live drop.

## Spec Coverage Map

| Brief requirement | Task |
| --- | --- |
| 40 offers, 2 games, categories, price, opening time, stock; one opens during demo | Task 2 |
| Search, game/category/date filters, live-only | Task 4, Task 11 |
| Upcoming countdown; cannot reserve before open | Task 5, Task 11 |
| Pooled 1–3 units, all-or-nothing, configurable TTL default 5 | Task 5 |
| No extension; expiry returns units | Task 6 |
| Sold + reserved never exceeds stock; no negative | Task 1 constraints, Task 5 proof test |
| Mock pay page succeed/fail; webhook confirms, not redirect | Task 7, Task 12 |
| Duplicate webhook creates one order | Task 8 proof test |
| 2 seeded players; My purchases; server-side isolation | Tasks 2, 3, 9, 13 |
| 200 parallel attempts / 20 units → exactly 20 | Task 5 |
| Controlled-clock expiry + duplicate webhook test | Tasks 6, 8 |
| DECISIONS.md three decisions + AI workflow | Task 14 |
| README 3 commands, test logins, cut list | Task 14 |
| AI_LOG.md, CLAUDE.md and AGENTS.md; real commit history | Task 14 and every task commit |
| Optional section 6 | Optional Backlog |
