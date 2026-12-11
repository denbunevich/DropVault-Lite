# DropVault Lite

DropVault Lite is a limited-drop store for game items with pooled stock: players reserve 1–3 units of a drop for five minutes, pay through a mock payment provider, and only the provider's webhook confirms the order. It is an npm-workspaces monorepo with a Fastify + Prisma + PostgreSQL API, a Vite + React web app, a separate Express mock payment provider, and a shared package holding the DTOs and Zod schemas both clients use. Inventory correctness is the core of the design: an atomic conditional `UPDATE` plus PostgreSQL `CHECK` constraints guarantee sold + reserved never exceeds stock, reservations expire lazily on reads and via a periodic sweeper, and webhook handling is idempotent under duplicate and late deliveries.

## Quick start

```bash
docker compose up -d --wait
npm install
npm run dev
```

`npm run dev` runs the database migrations and the idempotent seed before starting the API (:4000), the web app (:5173) and the mock payment provider (:4001). The first seed creates drops opening 2 minutes later, so an upcoming countdown goes live while you explore. If the `dropvault_test` database is missing on an existing Docker volume, reset it once with `docker compose down -v && docker compose up -d --wait`.

No `.env` file is required: documented local defaults are built into `apps/api/src/core/config.ts` (see `.env.example`). The database credentials and seeded logins below are local demo values, not secrets.

## Test logins

| Username  | Password       |
| --------- | -------------- |
| `player1` | `dropvault123` |
| `player2` | `dropvault123` |

## Tests

```bash
npm test          # API, mock-pay and web test suites
npm run verify    # typecheck + all tests + build (the definition of done)
```

The two deterministic proof tests are the no-oversell test (200 parallel reservation attempts on a 20-unit offer produce exactly 20 successes) and the controlled-clock expiry + duplicate-webhook tests. Tests never sleep and never depend on wall-clock time; expiry is driven by an injected fake clock.

## Demo script

1. Log in as `player1` at http://localhost:5173.
2. On the Offers page, filter by game or category, or toggle "Live only"; upcoming drops show an opening countdown.
3. Reserve 1–3 units of a live drop — the dialog shows the total and a five-minute expiry countdown.
4. Click **Pay now** to land on the mock provider pay page (:4001) and choose **Succeed**.
5. You are redirected to the checkout result page, which polls until the webhook confirms the order.
6. Reopen the pay page URL and click the retry button to deliver the same webhook again: the result stays confirmed and still exactly one order exists.
7. Open **My purchases** to see the confirmed order.

## What was cut

None of the optional items from section 6 of the candidate brief are implemented:

- QR code on purchase receipts
- Live stock updates for other players (polling, SSE or WebSocket)
- Per-player purchase limit
- Webhook signature verification
- Minimal admin page (create a drop, list orders)
- Caching write-up (what to cache during a live drop)

Also out of scope per the brief: registration, real payments, numbered stock, gifting, Redis/queues, and cloud deployment.

## Layout

- `apps/api` — Fastify API, organized by feature module (`auth`, `offers`, `games`, `reservations`, `payments`, `purchases`); routes validate HTTP, services hold use cases, repositories own Prisma queries
- `apps/web` — Vite + React client (router shell, login, offers with URL filters, reserve/payment dialog, checkout polling, My purchases)
- `apps/mock-pay` — Express fake payment provider (pay page, webhook delivery with duplicate retry)
- `packages/shared` — DTO types and Zod request schemas shared by API and web
