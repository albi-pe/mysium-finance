// Print matching positioned lines across many PDFs: `bun scripts/grepall.ts <regex> files...`.
import { extractWords, wordLines } from "../src/pdf";
const re = new RegExp(process.argv[2]!);
for (const f of process.argv.slice(3)) {
  const t = await extractWords(new Uint8Array(await Bun.file(f).arrayBuffer()));
  for (const l of wordLines(t.words)) {
    const s = l.map((w) => `${Math.round(w.x0)}:${w.text}`).join(" | ");
    if (re.test(s)) console.log(f.split("/").pop()!.slice(0, 12), l[0]!.page, Math.round(l[0]!.y1), s);
  }
}
