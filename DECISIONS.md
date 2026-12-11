# Decisions

Three decisions the brief requires, plus how the AI workflow actually ran.

## 1. Inventory and concurrency

**Options considered**

- **Row locks** (`SELECT ... FOR UPDATE` on the offer, then read-modify-write): correct, but every buyer serializes on the offer row and lock management is easy to get subtly wrong.
- **Optimistic versioning** (a version column with retry loops): contended drops would mostly collide and retry; failures surface as spurious conflicts.
- **Redis script**: fast, but adds a second source of truth that must stay consistent with PostgreSQL counters.
- **Atomic conditional `UPDATE` plus database `CHECK` constraints**: one statement claims units only if they are actually free.

**Choice**

An atomic conditional update inside the reservation transaction:

```sql
UPDATE "Offer"
SET "reservedUnits" = "reservedUnits" + $qty
WHERE id = $offerId
  AND "reservedUnits" + "soldUnits" + $qty <= "stockUnits"
```

PostgreSQL `CHECK` constraints (`reservedUnits >= 0`, `soldUnits >= 0`, `reservedUnits + soldUnits <= stockUnits`) are the second line of defence. The proof test fires 200 parallel reservations at a 20-unit offer and asserts exactly 20 successes with counters never negative.

**Trade-off**

A hot drop serializes on its single offer row. That contention is acceptable at this scale and in exchange the invariant holds even under a launch spike with no extra infrastructure.

## 2. Reservation expiry

**Options considered**

- **Redis TTL keys**: natural fit for expiry, but couples correctness to a second store and reintroduces divergence risk.
- **Job queue / scheduler**: precise firing, but infrastructure the brief rules out and extra moving parts for one timer.
- **Database state with lazy expiry plus a sweeper**: `expiresAt` lives on the reservation row in PostgreSQL.

**Choice**

The reservation row is the state. Every offer read, reservation and payment start first expires due holds (`expireDue`), and a periodic sweeper (default every 5s, `EXPIRY_SWEEP_INTERVAL_MS`) expires anything those paths missed. Expiry marks the reservation `EXPIRED` and returns its units under `FOR UPDATE SKIP LOCKED`, so concurrent expiry paths cannot double-release. Reservations cannot be extended or renewed.

**Trade-off**

Cleanup can lag by up to one sweep interval for paths that do not trigger lazy expiry, and read paths do a little extra work. In exchange there is exactly one source of truth and no infrastructure beyond PostgreSQL.

## 3. Webhooks

**Options considered**

- **Dedupe by event id only**: misses provider retries that mint a new event id.
- **Rely on the unique order constraint**: the second delivery becomes a database error instead of a clean, understood outcome.
- **Layered idempotency**: unique provider event id, reservation row lock, unique order per reservation.

**Choice**

`PaymentRepository.handleWebhook` runs one transaction: record the `PaymentEvent` by its unique `providerEventId` (duplicates return `DUPLICATE`); lock the reservation row `FOR UPDATE`; then branch on its status. `CONFIRMED` returns `ALREADY_CONFIRMED`. An expired or due reservation never creates an order — a success records the payment as `LATE_SUCCEEDED` for a refund, leaving any resold units untouched. A failed webhook expires the reservation and returns its units immediately. Otherwise the offer moves units from reserved to sold (guarded by `reservedUnits >= quantity`), one `Order` is created under the unique `Order.reservationId`, and the reservation and payment are marked confirmed/succeeded. The browser redirect never confirms anything.

**Trade-off**

There is no automatic refund path for late successes — the payment is recorded as `LATE_SUCCEEDED` for manual handling, which is the correct scope for a mock provider.

## 4. AI workflow

No Claude Code session exists for this work. Everything was built in OpenCode with the superpowers skills: a written plan first (`docs/superpowers/plans/2026-12-10-dropvault-lite.md`), then inline execution task by task with test-driven development (write the failing test, watch it fail, implement, watch it pass), one commit per task, and no commit without explicit human approval. Project guidance lives in `CLAUDE.md` and its mirror `AGENTS.md` (commands, inventory invariants, style rules, commit policy), kept in lockstep whenever guidance changed. `AI_LOG.md` is the contemporaneous, append-only record of the real prompts and which tool produced each artifact.

One real example of the AI being wrong: in Task 12 the generated web client always sent `content-type: application/json`, even for bodyless POSTs, so Fastify rejected the empty JSON body on "Pay now"; the API error handler then masked that 400 — and malformed-JSON/Zod 400s in general — as a 500. The human caught it from the server log during manual testing. It was reproduced with failing tests at all three layers (client content-type, empty-body parsing, error-handler status mapping) and fixed RED-to-GREEN before the commit.
