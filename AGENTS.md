# AGENTS.md

Instructions for AI coding agents (Claude Code, Codex, Cursor, Copilot, Gemini and others)
working in this repository. Humans: see [CONTRIBUTING.md](CONTRIBUTING.md). The two agree.

## Project in one paragraph

Self-hosted personal finance. A Bun workspace with three packages: `packages/core` (PDF word
extraction, bank parsers, categoriser, SQL migrations, job queue), `packages/server` (Hono
backend and the worker, one image), and `packages/web` (Next.js, OIDC sign-in). Read
[docs/architecture.md](docs/architecture.md) before changing data flow.

## Commands

```bash
bun install                      # once
bun run test                     # all unit tests
bun run typecheck                # core, server, web
cd packages/web && bun --bun ./node_modules/.bin/next build   # the web build CI runs
cd packages/core && bun scripts/dump.ts file.pdf              # a PDF as positioned words
cd packages/core && bun scripts/check.ts <dir>                # parse a folder, report reconciliation
```

Run tests, the typecheck and the web build before you say a change works. Bun strips types
without checking them, so a passing run proves nothing about types.

## Rules

- **Money is integer Rappen.** Never introduce floats for amounts, in SQL or TypeScript.
- **Every parser must be gated by the document's own totals.** A parse that does not
  reconcile must not create bookings. Do not loosen a check to make a file pass; find out why
  it fails. The only tolerances allowed are the bank's own documented rounding (for example,
  card bills rounded to 5 Rappen).
- **Never double count.** A document that confirms a booking already on a statement is
  evidence, not a new booking.
- **Bump `PARSER_VERSION`** (`packages/core/src/parsers/index.ts`) with any parser change.
- **Migrations are append-only**: add `packages/core/src/db/migrations/NNN_name.sql`, never
  edit an applied one. They run at startup under an advisory lock.
- **Never commit real financial documents or personal data**, not even in test fixtures. Use
  synthetic values and placeholder names (`MUSTER ANNA`, `Pizzeria Roma`).
- **The browser never gets the backend token.** Client components call `/api/v1/...` on the
  web app, which proxies server-side.
- Mobile first: tap targets ≥ 44 px, works at 360 px, accessible charts (table fallback),
  `prefers-reduced-motion` respected.
- Measure models before adopting them: a categoriser layer is kept only if it beats the
  layer above it on held-out data.

## Commits and pull requests

Conventional Commits (`feat(core): …`, `fix(web): …`). The subject says what; the body says
why, and what was rejected. One concern per commit.
