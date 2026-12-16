// Print a PDF as positioned lines: `bun scripts/dump.ts file.pdf`. For writing parsers.
import { extractWords, wordLines as lines } from "../src/pdf";
const t = await extractWords(new Uint8Array(await Bun.file(process.argv[2]!).arrayBuffer()));
for (const l of lines(t.words))
  console.log(l[0]!.page, Math.round(l[0]!.y1), l.map((w) => `${Math.round(w.x0)}:${w.text}`).join(" | "));
