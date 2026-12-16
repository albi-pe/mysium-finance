# Contributing

Thanks for helping. The most valuable contribution is **a parser for another bank**, and
it is also the one that needs the most care.

## Adding a bank

1. Run `bun scripts/dump.ts statement.pdf` in `packages/core` to see the layout as positioned
   words.
2. Write `packages/core/src/parsers/<bank>.ts` returning a `ParsedStatement`, with checks
   derived from the document's own totals (opening + bookings = closing, section totals).
3. Register it in `parsers/index.ts` and bump `PARSER_VERSION`.
4. Run `bun scripts/check.ts <dir>` over as many real statements as you have. All must
   reconcile. Report the counts in your PR (for example, "47/47 statements reconcile").
5. Add unit tests with **synthetic** data only.

**Never attach real statements** to issues or PRs, and never commit them. If a layout needs
discussing, share an anonymised `dump.ts` excerpt.

## Everything else

- `bun run test`, `bun run typecheck` and the web build must pass.
- Conventional Commits; the body explains why.
- Amounts are integer Rappen. Migrations are append-only.

See [AGENTS.md](AGENTS.md) for the full rule set (it applies to humans too).
