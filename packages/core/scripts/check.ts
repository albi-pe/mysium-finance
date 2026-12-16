// Parse every supported PDF in a directory and report reconciliation:
// `bun scripts/check.ts <dir> [-v]`.
import { readdir } from "node:fs/promises";
import { extractWords } from "../src/pdf";
import { kindFromName, parse } from "../src/parsers";

const dir = process.argv[2]!;
const verbose = process.argv.includes("-v");
const stats: Record<string, { ok: number; bad: number; txns: number }> = {};
for (const f of (await readdir(dir)).sort()) {
  const kind = kindFromName(f);
  const pdf = await extractWords(new Uint8Array(await Bun.file(`${dir}/${f}`).arrayBuffer()));
  const r = parse(kind, pdf);
  if (!r) continue;
  const s = (stats[kind] ??= { ok: 0, bad: 0, txns: 0 });
  s.txns += r.txns.length;
  if (r.reconciled) s.ok++;
  else {
    s.bad++;
    console.log("FAIL", f.slice(0, 40), r.checks.filter((c) => !c.ok).map((c) => `${c.name}: want ${c.expected} got ${c.actual}`).join("; "));
  }
  if (verbose) for (const t of r.txns) console.log(" ", t.date, (t.amount / 100).toFixed(2), t.text, t.categoryHint ?? "", t.foreign ? JSON.stringify(t.foreign) : "");
}
console.log(stats);
