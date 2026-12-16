import { extractWords, jobs, wordLines, type Sql } from "@finance/core";
import { z } from "zod";
import { BadOutput, chatJson, config } from "./llm";
import { pathOf } from "./store";

/**
 * Receipts: extract (LLM) → match to a bank booking (deterministic) → split the
 * booking by line-item category.
 *
 * Item categories are provisional labels until the category taxonomy (003)
 * maps them; they cover what a receipt splits into, not every category.
 */
export const RECEIPT_CATEGORIES = [
  "groceries",
  "fuel",
  "household",
  "drugstore",
  "health",
  "clothing",
  "electronics",
  "restaurant",
  "takeaway",
  "alcohol_tobacco",
  "transport",
  "leisure",
  "deposit",
  "discount",
  "other",
] as const;

const Item = z.object({
  text: z.string(),
  qty: z.number().nullable(),
  amount: z.number().describe("line total in the receipt currency, negative for discounts and deposit returns"),
  category: z.enum(RECEIPT_CATEGORIES),
  line: z.number().int().nullable().describe("for text receipts: the line number the item is on"),
  bbox: z
    .array(z.number())
    .nullable()
    .describe("for images: [x0, y0, x1, y1] of the item line, each 0-1000 relative to the image"),
});
export const ReceiptSchema = z.object({
  merchant: z.string(),
  date: z.string().describe("YYYY-MM-DD"),
  currency: z.string().describe("ISO code, usually CHF"),
  total: z.number(),
  payment: z.string().nullable().describe("card, cash, TWINT, … as printed"),
  items: z.array(Item),
});
export type Extracted = z.infer<typeof ReceiptSchema>;

const SYSTEM = `You read Swiss shop receipts (German, French, Italian, English) and return JSON only.
List every purchased line item with its line total; include discounts (Rabatt, Aktion) and deposit
returns (Depot) as negative amounts. Do not list subtotals, VAT summaries, payment lines or change.
Pick each item's category from the allowed values: fuel for petrol/diesel/charging, groceries for food
and drinks bought to take home, drugstore for cosmetics and hygiene, household for cleaning and home goods.
The total is the amount actually paid.`;

const toRappen = (chf: number) => Math.round(chf * 100);

/** Items sum to the total within 5 Rappen (cash rounding). */
export function checkSum(e: Extracted): { ok: boolean; sum: number; total: number } {
  const sum = e.items.reduce((a, i) => a + toRappen(i.amount), 0);
  const total = toRappen(e.total);
  return { ok: e.items.length > 0 && Math.abs(sum - total) <= 5, sum, total };
}

/** Build the model input: the image, or for a PDF with text, numbered lines. */
async function input(file: { sha256: string; mime: string }) {
  const bytes = new Uint8Array(await Bun.file(pathOf(file.sha256)).arrayBuffer());
  if (file.mime === "application/pdf") {
    const pdf = await extractWords(bytes);
    const lines = wordLines(pdf.words.filter((w) => w.page === 1));
    if (lines.length < 3) throw new Error("scanned PDF receipts are not supported yet: upload a photo instead");
    const text = lines.map((l, i) => `${i}: ${l.map((w) => w.text).join(" ")}`).join("\n");
    return { kind: "text" as const, lines, content: `Receipt text, one numbered line per row:\n${text}` };
  }
  if (file.mime === "image/heic") throw new Error("HEIC is not supported by the vision model: upload JPEG or PNG");
  const url = `data:${file.mime};base64,${Buffer.from(bytes).toString("base64")}`;
  return {
    kind: "image" as const,
    lines: [],
    content: [
      { type: "text" as const, text: "Read this receipt. Give each item's bbox on the image (0-1000)." },
      { type: "image_url" as const, image_url: { url } },
    ],
  };
}

export async function extractReceipt(sql: Sql, fileId: string) {
  const [file] = await sql`select id, owner, sha256, mime from files where id = ${fileId}`;
  if (!file) return;
  const inp = await input(file as never);
  const model = inp.kind === "image" ? config().vision : config().text;
  const e = await chatJson({ model, system: SYSTEM, user: inp.content, schema: ReceiptSchema, name: "receipt" });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date)) throw new BadOutput(`date not ISO: ${e.date}`);
  const check = checkSum(e);
  const status = check.ok ? "extracted" : "review";
  const note = check.ok ? null : `items sum to ${(check.sum / 100).toFixed(2)}, total is ${(check.total / 100).toFixed(2)}`;

  await sql.begin(async (tx) => {
    const [r] = await tx`
      insert into receipts (owner, file_id, merchant, receipt_date, total, currency, payment_hint, status, note, model, matched_transaction_id, match_score)
      values (${file.owner}, ${fileId}, ${e.merchant}, ${e.date}, ${check.total}, ${e.currency.toUpperCase()}, ${e.payment}, ${status}, ${note}, ${model}, null, null)
      on conflict (file_id) do update set merchant = excluded.merchant, receipt_date = excluded.receipt_date, total = excluded.total,
        currency = excluded.currency, payment_hint = excluded.payment_hint, status = excluded.status, note = excluded.note,
        model = excluded.model, matched_transaction_id = null, match_score = null, updated_at = now()
      returning id`;
    await tx`delete from transaction_splits where source = 'receipt' and receipt_item_id in (select id from receipt_items where receipt_id = ${r!.id})`;
    await tx`delete from receipt_items where receipt_id = ${r!.id}`;
    for (const [n, it] of e.items.entries()) {
      const bbox = boxFor(inp, it);
      await tx`insert into receipt_items (receipt_id, position, text, qty, amount, category_label, bbox)
               values (${r!.id}, ${n}, ${it.text}, ${it.qty}, ${toRappen(it.amount)}, ${it.category}, ${bbox ? tx.json(bbox as never) : null})`;
    }
    if (check.ok) await jobs.enqueue(tx as never, "receipt_match", { receiptId: r!.id });
  });
}

/** Text receipts get the box of the cited line (PDF points); images keep the model's 0-1000 box. */
function boxFor(inp: Awaited<ReturnType<typeof input>>, it: z.infer<typeof Item>) {
  if (inp.kind === "text" && it.line != null) {
    const l = inp.lines[it.line];
    if (!l?.length) return null;
    return {
      unit: "pt",
      page: 1,
      x0: Math.min(...l.map((w) => w.x0)),
      y0: Math.min(...l.map((w) => w.y0)),
      x1: Math.max(...l.map((w) => w.x1)),
      y1: Math.max(...l.map((w) => w.y1)),
    };
  }
  if (inp.kind === "image" && it.bbox?.length === 4) {
    const [x0, y0, x1, y1] = it.bbox as [number, number, number, number];
    return { unit: "permille", x0, y0, x1, y1 };
  }
  return null;
}

// ── matching ─────────────────────────────────────────────────────────────────

export interface Candidate {
  id: string;
  booking_date: string;
  purchase_date: string | null;
  amount: number; // Rappen, negative = spending
  counterparty: string | null;
  text: string;
  fx: { currency: string; amount: number } | null;
}
export interface ReceiptFacts {
  merchant: string;
  date: string;
  total: number; // Rappen, receipt currency
  currency: string;
}

const STOP = new Set(["ag", "sa", "gmbh", "the", "und", "de", "la", "le", "ch", "kauf", "dienstleistung", "vom", "apple", "pay", "twint"]);
export const tokens = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .split(/[^a-z]+/)
      .filter((t) => t.length > 2 && !STOP.has(t)),
  );

/** Share of the receipt's merchant tokens that appear in the booking (prefix match both ways). */
export function merchantSimilarity(a: string, b: string): number {
  const ta = tokens(a);
  const tb = [...tokens(b)];
  if (!ta.size || !tb.length) return 0;
  let hit = 0;
  for (const t of ta) if (tb.some((u) => u.startsWith(t) || t.startsWith(u))) hit++;
  return hit / ta.size;
}

const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** 0 when the booking cannot be this receipt; otherwise a score in (0, 1]. */
export function score(r: ReceiptFacts, c: Candidate): number {
  if (c.amount >= 0) return 0;
  const paid = -c.amount;
  let amount = 0;
  if (r.currency === "CHF" && paid === r.total) amount = 1;
  else if (c.fx && c.fx.currency === r.currency && c.fx.amount === r.total) amount = 1;
  else if (r.currency !== "CHF" && Math.abs(paid - r.total) / r.total <= 0.02) amount = 0.6;
  // Card FX: the CHF amount moves with the rate and the processing surcharge.
  else if (c.fx && c.fx.currency === r.currency && Math.abs(c.fx.amount - r.total) / r.total <= 0.02) amount = 0.6;
  if (!amount) return 0;
  // A card bill has the purchase date; an account statement only the booking date, 0-5 days later.
  const d = c.purchase_date ? Math.abs(days(r.date, c.purchase_date)) : days(r.date, c.booking_date);
  if (d < 0 || d > 5) return 0;
  const date = 1 - d / 6;
  const merchant = merchantSimilarity(r.merchant, `${c.counterparty ?? ""} ${c.text}`);
  return 0.5 * amount + 0.25 * date + 0.25 * merchant;
}

export const STRONG = 0.75;

/** The single candidate to link, or why not. */
export function decide(scored: { c: Candidate; s: number }[]): { link?: Candidate; s?: number; status: "matched" | "ambiguous" | "unmatched" } {
  const ranked = scored.filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
  const [best, second] = ranked;
  if (!best) return { status: "unmatched" };
  if (best.s >= STRONG && (!second || best.s - second.s >= 0.15)) return { link: best.c, s: best.s, status: "matched" };
  return { status: "ambiguous", s: best.s };
}

/**
 * Split `amount` (Rappen, signed) over groups in proportion to their weights,
 * summing exactly; the rounding remainder goes to the largest group.
 */
export function splitAmount(amount: number, weights: number[]): number[] {
  const total = weights.reduce((a, b) => a + b, 0);
  if (!weights.length) return [];
  if (total === 0) return weights.map((_, i) => (i === 0 ? amount : 0));
  const parts = weights.map((w) => Math.round((amount * w) / total));
  const rest = amount - parts.reduce((a, b) => a + b, 0);
  let big = 0;
  for (let i = 1; i < weights.length; i++) if (Math.abs(weights[i]!) > Math.abs(weights[big]!)) big = i;
  parts[big]! += rest;
  return parts;
}

export async function matchReceipt(sql: Sql, receiptId: string) {
  const [r] = await sql`select id, owner, merchant, receipt_date::text as date, total, currency, status
                        from receipts where id = ${receiptId}`;
  if (!r || !["extracted", "ambiguous", "unmatched"].includes(r.status)) return;
  const facts: ReceiptFacts = { merchant: r.merchant ?? "", date: r.date, total: Number(r.total), currency: r.currency };
  const cands = (await sql`
    select t.id, t.booking_date::text, t.purchase_date::text, t.amount::int as amount, t.counterparty, t.text, t.fx
    from transactions t
    where t.owner = ${r.owner} and t.amount < 0
      and t.booking_date between ${facts.date}::date - 1 and ${facts.date}::date + 6
      and not exists (select 1 from receipts x where x.matched_transaction_id = t.id)`) as unknown as Candidate[];
  const d = decide(cands.map((c) => ({ c, s: score(facts, { ...c, amount: Number(c.amount) }) })));
  if (!d.link) {
    await sql`update receipts set status = ${d.status}, match_score = ${d.s ?? null}, updated_at = now() where id = ${r.id}`;
    return;
  }
  await sql.begin(async (tx) => {
    const user = await tx`select 1 from transaction_splits where transaction_id = ${d.link!.id} and source = 'user' limit 1`;
    if (user.length) {
      // Never overwrite a split the user made by hand; flag it instead.
      await tx`update receipts set status = 'ambiguous', note = 'the booking already has a manual split', match_score = ${d.s!}, updated_at = now() where id = ${r.id}`;
      return;
    }
    const items = await tx`select id, amount::int as amount, category_label from receipt_items where receipt_id = ${r.id} order by position`;
    const groups = new Map<string, { weight: number; ids: string[] }>();
    for (const it of items) {
      const g = groups.get(it.category_label) ?? { weight: 0, ids: [] };
      g.weight += Number(it.amount);
      g.ids.push(it.id);
      groups.set(it.category_label, g);
    }
    // Discounts and deposits fold into the purchase they reduce, not into a negative split.
    const entries = [...groups.entries()].filter(([, g]) => g.weight > 0);
    const parts = splitAmount(Number(d.link!.amount), entries.map(([, g]) => g.weight));
    await tx`delete from transaction_splits where transaction_id = ${d.link!.id} and source <> 'user'`;
    for (const [i, [label, g]] of entries.entries())
      await tx`insert into transaction_splits (transaction_id, amount, category_label, source, confidence, receipt_item_id)
               values (${d.link!.id}, ${parts[i]!}, ${label}, 'receipt', 1, ${g.ids.length === 1 ? g.ids[0]! : null})`;
    await tx`update receipts set status = 'matched', matched_transaction_id = ${d.link!.id}, match_score = ${d.s!}, note = null, updated_at = now()
             where id = ${r.id}`;
  });
}

/** After a statement import, try every receipt still waiting for its booking. */
export async function rematchAll(sql: Sql, owner: string) {
  const open = await sql`select id from receipts where owner = ${owner} and status in ('extracted', 'unmatched', 'ambiguous')`;
  for (const r of open) await matchReceipt(sql, r.id);
}
