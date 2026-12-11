# CLAUDE.md

DropVault Lite is a limited-drop store: a Fastify + Prisma + PostgreSQL API, a Vite + React web app, and a separate Express mock payment provider, in one npm-workspaces monorepo.

## Commands

```bash
docker compose up -d          # PostgreSQL 16 (dropvault + dropvault_test)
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
- `apps/api/src/modules/<feature>/` — feature modules (`auth`, `offers`, `games`; `reservations`, `payments`, `purchases` follow). Routes validate and map HTTP, services hold use cases, repositories own Prisma queries, and module-specific helpers stay in the folder. The read-only `games` module has routes + repository only; its route passes `db` to `listGames`.
- `apps/api/src/server.ts` — process entry point; one `PrismaClient`, graceful `SIGINT`/`SIGTERM` shutdown.
- `apps/api/prisma/schema.prisma` — `Player`, `Session`, `Game`, `Offer`, `Reservation`, `Payment`, `PaymentEvent`, `Order`.
- `apps/api/prisma/migrations/` — schema migrations including the inventory `CHECK` constraints.
- `apps/web` — Vite React client (placeholder in Task 1).
- `apps/mock-pay` — Express fake payment provider with `GET /health` (placeholder in Task 1).

## Inventory rules (non-negotiable)

1. **Pooled stock invariant.** `reservedUnits >= 0`, `soldUnits >= 0`, and `reservedUnits + soldUnits <= stockUnits`, enforced by PostgreSQL `CHECK` constraints and an atomic conditional `UPDATE`.
2. **All-or-nothing reservations.** A reservation holds 1–3 units for `RESERVATION_TTL_MINUTES` (default 5). It cannot be extended or renewed; when it expires, its units return to stock for everyone.
3. **Webhook-only confirmation.** An order is created only by the payment webhook, never by a browser redirect. Duplicate webhooks must not create a second order.

## Style

TypeScript strict mode, Zod at every request boundary, no `any`. Routes never run Prisma queries; repositories own data access. Services receive dependencies explicitly — no `app.db` or `app.clock` decorations. Tests are deterministic: no sleeps and no wall-clock dependence — use the injected `Clock`.

## Commit policy

Do not commit without the human partner's explicit approval for that commit. Make and verify the changes, show the diff or a summary, and wait for approval before running `git commit`. This overrides any plan or task step that says to commit.

## Keeping this file current

`CLAUDE.md` and `AGENTS.md` are mirrors. Every task that changes commands, architecture, inventory rules or style updates both files in the same commit, so an agent reading either file gets the same current guidance.
