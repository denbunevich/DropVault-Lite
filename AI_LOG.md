# AI Log

This file records the real prompts that drove the build, in order. It is append-only. Do not reconstruct prompts after the fact.

## 2026-12-10 — Setup and plan

- Tool: OpenCode controller session (not Claude Code). No Claude Code session exists for this work.
- Outcome: repository initialized; the candidate PDF, the transcribed spec and the implementation plan committed as `decb6e9`.
- Prompts, in order:

1. User:

```
@writing-plans Read @FullStack_DropVault_Lite_Candidate_Brief.pdf Do not write code yet. Create an implementation plan, use React + TypeScript, Node.js, TypeScript, PostgreSql
```

2. User, after reviewing the plan:

```
yes
```

3. User, answering the execution-method question:

```
Subagent-driven (Recommended)
```

4. User:

```
ask me before committing
```

## 2026-12-10 — Task 1: monorepo foundation, schema, health endpoint

- Tool: OpenCode subagent session, model DeepSeek V4.1 Flash Free (not Claude Code).
- Prompt, verbatim:

```
You are implementing Task 1: Monorepo foundation, schema, and health endpoint for DropVault Lite.

## Task Description

Read your task brief first — it is your requirements, with exact values to use verbatim:
`D:\Dev\DropVault-Lite\.superpowers\sdd\2026-12-10-dropvault-lite\task-1-brief.md`

The full plan is at `D:\Dev\DropVault-Lite\docs\superpowers\plans\2026-12-10-dropvault-lite.md`; the spec is `D:\Dev\DropVault-Lite\docs\specs\dropvault-lite-brief.md`. Do not read the whole plan unless the brief leaves a cross-task question; the brief is the task.

## Context

This is a fresh project. The repo is already initialized on branch `feat/dropvault-lite`; the PDF, spec transcript and plan are committed in `decb6e9`. Do NOT run `git init` again and do NOT rewrite the committed docs. Docker Desktop is installed and its daemon is running. Work from `D:\Dev\DropVault-Lite`.

Task 1 creates the npm-workspaces monorepo, the Prisma schema and migration (including the CHECK constraints), the Fastify health endpoint, and minimal web/mock-pay placeholders so `npm run dev` works. Later tasks build on `buildApp({ db, clock })`, the shared DTOs, and the database schema.

## Decisions you must carry

- The app must run with no `.env` file. `config.ts` supplies local defaults; `db.ts` sets `process.env.DATABASE_URL ??= config.databaseUrl` before constructing `PrismaClient`. Prisma CLI scripts use `dotenv -e ../../.env.example -- prisma ...`.
- Commit the initial `CLAUDE.md` and `AI_LOG.md` skeletons as the brief requires; do not fabricate prompts.
- `git init` in the brief is already satisfied. Commit the scaffold with the brief's message after all tests/typecheck pass.
- Use the exact package/script/dependency details in the brief. If an install command needs adjustment for Windows, keep the same script names and explain it in your report.

## Your Job

1. Implement exactly what Task 1 specifies.
2. Follow the TDD steps in the brief: write the health test, observe the expected failure, implement, observe pass.
3. Run the focused test, `npm run typecheck`, and a quick `npm run dev` / health smoke check.
4. Commit the scaffold.
5. Self-review your own diff.
6. Write your full report to `D:\Dev\DropVault-Lite\.superpowers\sdd\2026-12-10-dropvault-lite\task-1-report.md`.

## You Do Not Dispatch Subagents

Do all work yourself. Never spawn a subagent, helper, or reviewer. The controller will dispatch a fresh reviewer after your report.

## Report Back

Return ONLY (under 15 lines):
- Status: DONE | DONE_WITH_CONCERNS | BLOCKED | NEEDS_CONTEXT
- Commits created (short SHA + subject)
- One-line test summary
- Concerns, if any
- The report file path

If BLOCKED or NEEDS_CONTEXT, put the specifics in the final message.
```

## 2026-12-10 — Guidance files (controller instruction)

- User prompt, verbatim:

```
create AGENTS.md and update with data from CLAUDE.md, and update  AGENTS.md in each step like as CLAUDE.md
```

- Action: created `AGENTS.md` as a mirror of `CLAUDE.md` (same commands, architecture map, inventory rules and style). Added a "Keeping this file current" section to both files stating they are mirrors and must be updated in lockstep. Updated the implementation plan's Global Constraints and Task 1/Task 14 steps so every future task carries both files. No code changed.

## 2026-12-10 — Task 2: seed data and test factories

- User prompt, verbatim:
```
commit it
```
- Tool: OpenCode subagent session, model DeepSeek V4.1 Flash Free (not Claude Code).
- Prompt, verbatim:

```
You are implementing Task 2: Seed data and test factories for DropVault Lite.

## Task Description

Read your task brief first — it is your requirements, with exact values to use verbatim:
`D:\Dev\DropVault-Lite\.superpowers\sdd\2026-12-10-dropvault-lite\task-2-brief.md`

The full plan is at `D:\Dev\DropVault-Lite\docs\superpowers\plans\2026-12-10-dropvault-lite.md`; the spec is `D:\Dev\DropVault-Lite\docs\specs\dropvault-lite-brief.md`. Do not read the whole plan unless the brief leaves a cross-task question; the brief is the task.

## Context

Task 1 is committed as `679af41`. It created the npm-workspaces monorepo, the Prisma schema and CHECK-constrained migration, the Fastify `buildApp({ db, clock })` shell, `packages/shared`, and test harness files:
- `apps/api/tests/setup.ts` exists and sets `DATABASE_URL` from `TEST_DATABASE_URL` (default `postgresql://dropvault:dropvault@localhost:5432/dropvault_test`) and `NODE_ENV=test`.
- `apps/api/tests/global-setup.ts` exists and runs `prisma migrate deploy` against the test DB.
- `apps/api/vitest.config.ts` exists with node environment, fileParallelism false and 30s timeouts.
- `apps/api/prisma/seed.ts` is a Task 1 PLACEHOLDER that only counts rows — replace it wholesale with the real seed. Do not treat it as an existing implementation to extend.
- `resetDb` truncates in FK-safe order with `RESTART IDENTITY CASCADE`; the table list in the brief is authoritative.

Docker Desktop daemon is running (PostgreSQL is up via `docker compose`; both `dropvault` and `dropvault_test` databases exist). Work from `D:\Dev\DropVault-Lite`. Read the existing Task 1 files you build on before writing.

## Constraints you must carry

- No `.env` file required. Prisma CLI scripts use `dotenv -e ../../.env.example -- prisma ...` already wired in `apps/api/package.json`.
- Tests must be deterministic: no sleeps, no dependence on wall-clock time. The seed takes an injectable `now`.
- `CLAUDE.md` and `AGENTS.md` are mirrors and must stay identical except for their first-line title. If this task changes commands, architecture map, inventory rules or style guidance, update BOTH in the same change. If nothing in that guidance changes, say so in your report.
- USER OVERRIDE: do NOT create any git commit, do not amend, do not revert. Leave the completed work uncommitted (staged or unstaged is fine). The controller asks the user before committing.

## Your Job

1. Implement exactly what Task 2 specifies.
2. Follow the TDD steps in the brief: write the failing seed test, observe the expected failure, implement, observe pass.
3. Run the focused test, `npm run test -w @dropvault/api`, `npm run typecheck`, and `npm run db:setup` twice to prove idempotency.
4. Do NOT commit.
5. Self-review your own diff. Explicitly re-read the brief's Interfaces section and confirm every exported signature matches.
6. Write your full report to `D:\Dev\DropVault-Lite\.superpowers\sdd\2026-12-10-dropvault-lite\task-2-report.md`, including the exact test commands and observed output summaries, the idempotency run output, whether AGENTS.md/CLAUDE.md needed updating, and any concerns.

## You Do Not Dispatch Subagents

Do all work yourself. Never spawn a subagent, helper, or reviewer. The controller will dispatch a fresh reviewer after your report.

## Report Back

Return ONLY (under 15 lines):
- Status: DONE | DONE_WITH_CONCERNS | BLOCKED | NEEDS_CONTEXT
- Commits created (must be "None")
- One-line test summary
- Concerns, if any
- The report file path

If BLOCKED or NEEDS_CONTEXT, put the specifics in the final message.
```

- User follow-up, verbatim:
```
where you use factories.ts ?
```
- Controller finding: `apps/api/tests/factories.ts` was imported by no test. The user chose "Add factory smoke test (Recommended)". The same implementer session was instructed to add `apps/api/tests/factories.test.ts` covering all four factories, deterministically, without changing factory code or committing. Result: 8 tests, API suite 10/10, typecheck pass; factories unchanged. This entry was written by the controller after the user said `commit it` for Task 2; it is not fabricated.

## 2026-12-10 — Task 4: offer list API with search, filters and live state

- Tool: OpenCode session using the executing-plans skill (inline execution, not Claude Code).
- User prompt, verbatim:

```
@executing-plans start Task 4
```

- Action: implemented Task 4 of `docs/superpowers/plans/2026-12-10-dropvault-lite.md` (BASE `f551565`) on branch `feat/dropvault-lite`: `apps/api/src/offers/{repository,routes}.ts`, registered in `apps/api/src/app.ts`, with `apps/api/tests/offers.test.ts`. No commit was created: the standing ruling is to ask the user before committing.
