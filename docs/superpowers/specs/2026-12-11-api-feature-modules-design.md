# API Feature-Module Architecture Design

**Date:** 2026-12-11
**Status:** proposed
**Scope:** `apps/api/src`, the implementation plan, and the architecture sections of `AGENTS.md` / `CLAUDE.md`

## Intent

The API currently mixes layouts: `auth/` owns service, session and hook but its routes live in `src/routes/auth.ts`; `offers/` owns repository and routes; `clock`, `config`, `db`, `errors` sit at the root; `app.ts` decorates the Prisma client and clock onto the Fastify instance, and handlers reach for them as service-located globals. Every future feature (reservations, payments, purchases) would add another root-level folder plus a route in a shared `routes/` directory.

The goal is a feature-based modular layout where each feature owns its HTTP boundary, use cases and persistence, and where dependency direction is explicit. This is a refactor for structure and SOLID boundaries, not a behavior change.

## Goals

- One folder per feature under `src/modules/<feature>/` containing routes, service, repository and module-specific helpers.
- A thin composition root in `src/app.ts` that constructs dependencies and registers modules.
- Cross-cutting code in `src/core/` (config, clock, db, errors) and Fastify-level plumbing in `src/plugins/`.
- Consistent module shape for reservations, payments and purchases before they are built.
- The plan's File Structure and Tasks 3–9 describe the new layout, with a dedicated behavior-preserving refactor task.

## Non-goals

- No endpoint, payload, status-code or database changes.
- No hexagonal ports/adapters, DI container, generic base repository or domain-entity layer.
- No web app or mock-provider changes.
- No test rewrites: tests keep calling `buildApp({ db, clock })` and `app.inject`.
- No new runtime dependencies.

## Anti-goals

- A `src/routes/` directory that collects routes from unrelated features.
- Handlers reading `app.db` / `app.clock` from a decorated instance.
- A shared `utils/` dumping ground for feature logic.
- Wrapping Prisma in abstractions that only forward calls.

## Constraints

- TypeScript strict mode, Zod at every request boundary, no `any`.
- Tests stay deterministic: injected `Clock`, no sleeps.
- `npm run verify` stays green after the refactor.
- `CLAUDE.md` and `AGENTS.md` stay mirrors and are updated in the same commit.
- One commit per task; the refactor is its own commit.

## Approaches considered

1. **Feature modules with layers inside (chosen).** `modules/<feature>/<feature>.{routes,service,repository,schemas}.ts`, plus `core/` and `plugins/`. Routed through an explicit composition root. Satisfies feature ownership and SOLID without ceremony; costs a few small files per feature.
2. **Hexagonal layout** (`domain/`, `application/`, `infrastructure/`, `interfaces/`). Strongest dependency inversion, but requires ports and adapters around Prisma for a three-endpoint CRUD surface. Rejected as disproportionate.
3. **Routes + service only, no repositories.** Fewest files, but Prisma queries and DTO mapping leak into use cases, which is exactly the coupling this refactor is meant to remove. Rejected.

## Design

### Target tree

```text
apps/api/src/
├─ app.ts                       # composition root: plugins + module registration
├─ server.ts                    # process entry, one PrismaClient, sweeper lifecycle
├─ core/
│  ├─ clock.ts                  # Clock, systemClock
│  ├─ config.ts                 # env-backed config
│  ├─ db.ts                     # process PrismaClient
│  └─ errors.ts                 # AppError
├─ plugins/
│  ├─ error-handler.ts          # AppError -> { error: { code, message } }
│  └─ auth.ts                   # createRequirePlayer(authService), request.player typing
├─ modules/
│  ├─ auth/
│  │  ├─ auth.routes.ts
│  │  ├─ auth.service.ts
│  │  ├─ auth.repository.ts
│  │  └─ session.ts             # token generation + SHA-256 hashing
│  ├─ offers/
│  │  ├─ offers.routes.ts
│  │  ├─ offers.service.ts
│  │  ├─ offers.repository.ts
│  │  ├─ offers.mapper.ts       # Prisma row -> OfferDto
│  │  └─ offers.schemas.ts      # query schema + ISO date parsing
│  ├─ games/
│  │  ├─ games.routes.ts
│  │  └─ games.repository.ts
│  ├─ reservations/             # added in Task 5
│  ├─ payments/                 # added in Tasks 7-8
│  └─ purchases/                # added in Task 9
└─ types/
   └─ fastify.d.ts              # request.player only
```

File names carry the feature prefix (`auth.service.ts`, not `service.ts`) so imports and editor tabs stay unambiguous. The folder still namespaces the module.

### Layer responsibilities

- **Routes** validate input (Zod/shared schemas), call the module service, map results to response objects, and throw `AppError` for HTTP concerns. No Prisma.
- **Services** own use-case logic and policy (bcrypt, token issuing, TTLs, filtering semantics). They receive `db`/`clock`/other services through an explicit deps object and never import Fastify.
- **Repositories** own Prisma queries and transactions. They receive `PrismaClient` (or a transaction client) as a parameter and return Prisma rows, not HTTP DTOs.
- **Mappers/helpers** are pure functions inside the feature folder.
- **Plugins** own Fastify wiring: the error handler and the `requirePlayer` pre-handler factory. `request.player` is declared in `types/fastify.d.ts`.

### Composition root

`buildApp({ db, clock })` becomes the only place that constructs services:

```ts
const clock = deps.clock ?? systemClock;
const authService = new AuthService({ db, clock, sessionTtlDays: config.sessionTtlDays });
const offersService = new OffersService({ db, clock });
const requirePlayer = createRequirePlayer(authService);

await app.register(cookie);
registerErrorHandler(app);
await registerAuthRoutes(app, { authService, requirePlayer });
await registerOfferRoutes(app, { offersService });
await registerGameRoutes(app, { db });
```

`app.decorate('db', ...)` and `app.decorate('clock', ...)` are removed; nothing in the tests or runtime uses them. The `requirePlayer` factory is passed to every authenticated module, so authorization stays a shared port without a global.

### Behavior preserved

The refactor is mechanical:

- `src/auth/service.ts` -> `modules/auth/auth.service.ts`; Prisma calls move to `auth.repository.ts`.
- `src/auth/session.ts` -> `modules/auth/session.ts`.
- `src/auth/hook.ts` -> `plugins/auth.ts`.
- `src/routes/auth.ts` -> `modules/auth/auth.routes.ts`.
- `src/offers/repository.ts` -> split into `offers.repository.ts` (queries) and `offers.mapper.ts` (DTO mapping); filtering stays in the service or repository as `OfferFilters`.
- `src/offers/routes.ts` -> `modules/offers/offers.routes.ts`; query schema moves to `offers.schemas.ts`.
- `listGames` moves from offers to `modules/games/games.repository.ts`; `GET /api/games` registers from `games.routes.ts`.
- Root `clock/config/db/errors` move to `core/`; imports update.
- Swagger of endpoints is unchanged: `/health`, `/api/auth/*`, `/api/offers*`, `/api/games`.

`buildApp`'s public contract stays `buildApp({ db, clock?, startSweeper? })`.

### Plan changes

- File Structure block: replace `src/auth`, `src/offers`, root files with the target tree; show planned `reservations/`, `payments/`, `purchases/` module shapes.
- Add **Task 4b: Extract feature-module architecture** after Task 4, with its own commit. It lists the moves, the import updates, `app.ts` rewiring, removal of the decorators, and verification (`npm test`, `npm run typecheck`).
- Tasks 3, 5, 6, 7, 8 and 9: update file paths and interfaces so new code is written directly into its module (`modules/reservations/reservations.service.ts`, `modules/payments/payments.webhook.ts`, and so on).
- Task 3's "Produces" now names `plugins/auth.ts` for `requirePlayer` and `modules/auth/auth.service.ts` for `AuthService`.
- Task 5's test context constructs `ReservationService` from the module path; no test-facing API changes.
- `AGENTS.md` / `CLAUDE.md`: architecture map updated in the same commit; no command or invariant changes.

### Verification

- `npm run typecheck` and `npm test` in `@dropvault/api` after the move.
- `npm run verify` before the refactor task is committed.
- Grep for stale imports (`../auth/`, `../routes/`, `../clock`) after the move.
- No test file should need changes; if one does, the refactor changed behavior and must be re-examined.

## Left to the builder

- Mechanical file moves and import rewrites.
- Choosing whether `OfferFilters` lives in `offers.service.ts` or `offers.repository.ts`; either is acceptable if routes do not import it.
- Whether `games` stays a separate module or is folded into offers later if the API grows; current design keeps it separate.
- The exact wording of the new plan task and architecture maps.

## Approval

Nothing is moved or edited until this design is approved.
