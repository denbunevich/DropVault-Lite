# AGENTS.md

DropVault Lite is a limited-drop store: a Fastify + Prisma + PostgreSQL API, a Vite + React web app, and a separate Express mock payment provider, in one npm-workspaces monorepo.

## Commands

```bash
docker compose up -d --wait  # PostgreSQL 16 (dropvault + dropvault_test)
npm install                   # installs workspaces and generates the Prisma client
npm run db:setup              # migrate and seed the local database
npm run dev                   # API :4000, web :5173, mock-pay :4001
npm run test                  # API, mock-pay and web tests
npm run typecheck             # every workspace
npm run build                 # every workspace
npm run verify                # typecheck + test + build
```

No `.env` file is required: `apps/api/src/core/config.ts` supplies the documented defaults and `apps/api/src/core/db.ts` sets `DATABASE_URL` before constructing `PrismaClient`. Prisma CLI scripts run through `dotenv -e ../../.env.example`.

## Architecture map

- `packages/shared/src/index.ts` — DTO types, enums, and Zod request schemas shared by API and web.
- `apps/api/src/app.ts` — composition root: constructs services, then registers plugins and feature routes.
- `apps/api/src/core/` — `config`, `db`, `clock`, `errors`; cross-cutting code, no request handling.
- `apps/api/src/plugins/` — Fastify wiring: the JSON error handler and the cookie-auth `requirePlayer` pre-handler.
- `apps/api/src/modules/<feature>/` — feature modules (`auth`, `offers`, `games`, `reservations`, `payments`, `purchases`). Routes validate and map HTTP, services hold use cases, repositories own Prisma queries, and module-specific helpers stay in the folder. The read-only `games` module has routes + repository only; its route passes `db` to `listGames`.
- `apps/api/src/server.ts` — process entry point; one `PrismaClient`, graceful `SIGINT`/`SIGTERM` shutdown.
- `apps/api/prisma/schema.prisma` — `Player`, `Session`, `Game`, `Offer`, `Reservation`, `Payment`, `PaymentEvent`, `Order`.
- `apps/api/prisma/migrations/` — schema migrations including the inventory `CHECK` constraints.
- `apps/api/prisma/seed.ts` — idempotent seed: 2 demo players, 2 games, 40 offers (one opens 2 minutes after seeding).
- `apps/web` — Vite + React client: router shell (`src/routes.tsx`), cookie auth (`src/auth/`, `src/components/RequireAuth.tsx`), offers with URL filters, reserve/payment dialog, checkout-result polling, and My purchases; the typed API client is `src/api/client.ts`.
- `apps/mock-pay` — Express fake payment provider: `GET /pay/:id` pay page, `POST /pay/:id` (succeed/fail webhook, then redirect), `POST /pay/:id/retry` (duplicate delivery), `GET /health`.

## Inventory rules (non-negotiable)

1. **Pooled stock invariant.** `reservedUnits >= 0`, `soldUnits >= 0`, and `reservedUnits + soldUnits <= stockUnits`, enforced by PostgreSQL `CHECK` constraints and an atomic conditional `UPDATE`.
2. **All-or-nothing reservations.** A reservation holds 1–3 units for `RESERVATION_TTL_MINUTES` (default 5). It cannot be extended or renewed; when it expires, its units return to stock for everyone.
3. **Webhook-only confirmation.** An order is created only by the payment webhook, never by a browser redirect. Duplicate webhooks must not create a second order.
4. **Server-side ownership.** Every reservation/payment/purchase read filters by `playerId` on the server; a non-owner gets `404`, never another player's data.

## Style

TypeScript strict mode, Zod at every request boundary, no `any`. Routes never run Prisma queries; repositories own data access. Services receive dependencies explicitly — no `app.db` or `app.clock` decorations.

Tests are deterministic: no sleeps and no wall-clock dependence — use the injected `Clock` (`FakeClock` in tests). Never run two API test processes concurrently: they share `dropvault_test` and truncate each other's tables. The proof tests that must always pass are the no-oversell test (200 parallel reservations on 20 units produce exactly 20 successes, `apps/api/tests/oversell.test.ts`) and the controlled-clock expiry + duplicate-webhook tests (`apps/api/tests/expiry.test.ts`, `apps/api/tests/webhook.test.ts`).

Definition of done: `npm run verify` green (typecheck + all workspace tests + build).

## Commit policy

Do not commit without the human partner's explicit approval for that commit. Make and verify the changes, show the diff or a summary, and wait for approval before running `git commit`. This overrides any plan or task step that says to commit.

## Keeping this file current

`CLAUDE.md` and `AGENTS.md` are mirrors. Every task that changes commands, architecture, inventory rules or style updates both files in the same commit, so an agent reading either file gets the same current guidance.
