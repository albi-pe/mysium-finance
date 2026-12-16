import { jobs, type Sql } from "@finance/core";
import { Hono } from "hono";

type Env = { Variables: { owner: string } };

/** Receipts and the inference status. Mounted under /v1, behind the backend's auth middleware. */
export function receiptRoutes(sql: Sql) {
  const app = new Hono<Env>();

  app.get("/receipts", async (c) => {
    const rows = await sql`
      select r.id, r.file_id, r.merchant, r.receipt_date, r.total, r.currency, r.status, r.match_score, r.note,
        t.booking_date as matched_date, t.counterparty as matched_counterparty, t.amount as matched_amount
      from receipts r left join transactions t on t.id = r.matched_transaction_id
      where r.owner = ${c.get("owner")} order by r.receipt_date desc nulls last, r.created_at desc`;
    return c.json({ receipts: rows });
  });

  /** By file id, because the documents page is keyed by file. Null until extraction has run. */
  app.get("/receipts/by-file/:fileId", async (c) => {
    const [r] = await sql`
      select r.*, t.booking_date as matched_date, t.counterparty as matched_counterparty, t.text as matched_text, t.amount as matched_amount
      from receipts r left join transactions t on t.id = r.matched_transaction_id
      where r.file_id = ${c.req.param("fileId")} and r.owner = ${c.get("owner")}`;
    if (!r) {
      const [job] = await sql`select status, error, attempts from jobs where kind = 'receipt_extract' and payload->>'fileId' = ${c.req.param("fileId")}
                              order by id desc limit 1`;
      return c.json({ receipt: null, items: [], splits: [], job: job ?? null });
    }
    const items = await sql`select id, position, text, qty, amount, category_label, bbox from receipt_items where receipt_id = ${r.id} order by position`;
    const splits = r.matched_transaction_id
      ? await sql`select amount, category_label, source from transaction_splits where transaction_id = ${r.matched_transaction_id} order by amount`
      : [];
    return c.json({ receipt: r, items, splits, job: null });
  });

  app.post("/receipts/:id/match", async (c) => {
    const [r] = await sql`select id from receipts where id = ${c.req.param("id")} and owner = ${c.get("owner")}`;
    if (!r) return c.json({ error: "not found" }, 404);
    await jobs.enqueue(sql, "receipt_match", { receiptId: r.id });
    return c.json({ queued: true });
  });

  /** Queue depth for inference and when the endpoint last answered, for "waiting for the MacBook". */
  app.get("/inference", async (c) => {
    const [q] = await sql`select count(*) filter (where status = 'queued')::int as queued,
                            count(*) filter (where status = 'running')::int as running,
                            count(*) filter (where status = 'failed')::int as failed
                          from jobs where requires = 'llm'`;
    const [seen] = await sql`select value, updated_at from kv where key = 'inference'`;
    return c.json({ ...q, lastSeen: seen?.updated_at ?? null, models: seen?.value?.models ?? [] });
  });

  return app;
}
