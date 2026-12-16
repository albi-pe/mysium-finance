// End-to-end receipt check against a scratch database and a mock OpenAI-compatible server:
// DATABASE_URL=… FINANCE_FILES_DIR=/tmp/f bun scripts/e2e-receipt.ts
// Uploads a fake receipt image, seeds the booking it was paid with, runs the worker's
// receipt_extract and receipt_match handlers, and prints the resulting splits.
import { connect, migrate } from "@finance/core";
import { ingest } from "../src/ingest";
import { _reset } from "../src/llm";
import { extractReceipt, matchReceipt } from "../src/receipts";

const server = Bun.serve({
  port: 0,
  fetch: async (req) => {
    if (new URL(req.url).pathname === "/v1/models") return Response.json({ data: [{ id: "vlm" }] });
    const content = JSON.stringify({ merchant: "Coop Pronto Bern", date: "2026-11-02", currency: "CHF", total: 84.5, payment: "Visa",
      items: [{ text: "Milch", qty: 1, amount: 1.95, category: "groceries", line: null, bbox: [80, 300, 920, 330] },
              { text: "Brot", qty: 1, amount: 3.4, category: "groceries", line: null, bbox: [80, 340, 920, 370] },
              { text: "Sandwich", qty: 1, amount: 18.05, category: "groceries", line: null, bbox: [80, 380, 920, 410] },
              { text: "Bleifrei 95", qty: 33.2, amount: 61.1, category: "fuel", line: null, bbox: [80, 420, 920, 450] }] });
    return Response.json({ choices: [{ message: { content } }] });
  },
});
process.env.OMLX_BASE_URLS = `http://127.0.0.1:${server.port}`;
process.env.OMLX_MODEL_VISION = "vlm";
_reset();

const sql = connect();
await migrate(sql);
const owner = `e2e-${Date.now()}`;
const [res] = await ingest(sql, owner, "IMG_0001.jpg", new TextEncoder().encode(`fake image ${owner}`));
const [job] = await sql`select kind, requires, payload from jobs where payload->>'fileId' = ${res!.id!}`;
console.log("queued:", job!.kind, job!.requires, job!.payload.model);

const [acct] = await sql`insert into accounts (owner, kind, number) values (${owner}, 'card', ${owner}) returning id`;
const [f] = await sql`select id from files where owner = ${owner}`;
const [txn] = await sql`insert into transactions (owner, account_id, file_id, booking_date, purchase_date, amount, text, counterparty, dedupe_key)
  values (${owner}, ${acct!.id}, ${f!.id}, '2026-11-04', '2026-11-02', -8450, 'COOP PRONTO BERN', 'Coop Pronto Bern', ${owner}) returning id`;
await sql`insert into transactions (owner, account_id, file_id, booking_date, amount, text, counterparty, dedupe_key)
  values (${owner}, ${acct!.id}, ${f!.id}, '2026-11-03', -8450, 'SBB', 'SBB', ${owner + "-2"})`;

await extractReceipt(sql, res!.id!);
const [r] = await sql`select id, status, total, merchant from receipts where file_id = ${res!.id!}`;
console.log("extracted:", r!.status, r!.merchant, Number(r!.total));
await matchReceipt(sql, r!.id);
const [m] = await sql`select status, matched_transaction_id = ${txn!.id} as right_txn, round(match_score::numeric, 2) as score from receipts where id = ${r!.id}`;
console.log("matched:", m);
const splits = await sql`select category_label, amount::int from transaction_splits where transaction_id = ${txn!.id} order by amount`;
console.log("splits:", splits.map((s) => `${s.category_label} ${(s.amount / 100).toFixed(2)}`).join(", "),
  "sum", splits.reduce((a, s) => a + s.amount, 0));
server.stop(true);
await sql.end();
