// First heading-like line after the address block per PDF, with page count: for classifying.
import { extractWords, wordLines } from "../src/pdf";
for (const f of process.argv.slice(2)) {
  const t = await extractWords(new Uint8Array(await Bun.file(f).arrayBuffer()));
  const l = wordLines(t.words).find(
    (l) => l[0]!.page === 1 && l[0]!.y1 > 240 && l[0]!.x0 < 70 && !/^(Herr|Frau|Telefon|www)/.test(l[0]!.text),
  );
  console.log(t.pages.length, l?.map((w) => w.text).join(" ").slice(0, 60), f.split("/").pop()!.slice(0, 50));
}
