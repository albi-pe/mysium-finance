// Run one real receipt through the configured inference endpoint against a scratch database:
// DATABASE_URL=… OMLX_BASE_URLS=… OMLX_API_KEY_FILE=… OMLX_MODEL_VISION=… bun scripts/try-receipt.ts <image>
// Prints what the model extracted and whether the items reconcile with the total.
import { connect, migrate } from "@finance/core";
import { ingest } from "../src/ingest";
import { available } from "../src/llm";
import { extractReceipt } from "../src/receipts";

const path = process.argv[2]!;
const sql = connect();
await migrate(sql);
console.log("endpoint:", (await available(true))?.base ?? "UNAVAILABLE", "model:", process.env.OMLX_MODEL_VISION);
const owner = `try-${Date.now()}`;
const [res] = await ingest(sql, owner, path.replace(/^.*\//, ""), new Uint8Array(await Bun.file(path).arrayBuffer()));
const t0 = performance.now();
await extractReceipt(sql, res!.id!);
console.log(`extraction took ${((performance.now() - t0) / 1000).toFixed(1)} s`);
const [r] = await sql`select id, merchant, receipt_date::text, total::int, currency, payment_hint, status, note from receipts where file_id = ${res!.id!}`;
console.log(r);
for (const it of await sql`select text, qty, amount::int, category_label, bbox from receipt_items where receipt_id = ${r!.id} order by position`)
  console.log(`  ${(it.amount / 100).toFixed(2).padStart(7)}  ${it.category_label.padEnd(10)} ${it.text}  ${it.bbox ? JSON.stringify([it.bbox.x0, it.bbox.y0, it.bbox.x1, it.bbox.y1]) : ""}`);
await sql.end();
