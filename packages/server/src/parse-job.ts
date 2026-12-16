import { counterparty, extractWords, parse, PARSER_VERSION, type Sql } from "@finance/core";
import { pathOf } from "./store";

/** Parse one stored file and replace its statement and bookings. Idempotent. */
export async function parseFile(sql: Sql, fileId: string) {
  const [file] = await sql`select id, owner, sha256, kind, mime from files where id = ${fileId}`;
  if (!file) return;
  if (file.mime !== "application/pdf") return; // receipts arrive with the inference step
  const pdf = await extractWords(new Uint8Array(await Bun.file(pathOf(file.sha256)).arrayBuffer()));
  const r = parse(file.kind, pdf);

  await sql.begin(async (tx) => {
    await tx`update parses set current = false where file_id = ${fileId}`;
    await tx`delete from transactions where file_id = ${fileId}`;
    await tx`delete from statements where file_id = ${fileId}`;
    if (!r) {
      await tx`insert into parses (file_id, parser, parser_version, status, pages, error)
               values (${fileId}, ${file.kind}, ${PARSER_VERSION}, 'review', ${tx.json(pdf.pages)}, 'no parser for this document type yet')`;
      return;
    }
    const status = r.reconciled ? "ok" : "review";
    await tx`insert into parses (file_id, parser, parser_version, status, checks, pages, summary)
             values (${fileId}, ${file.kind}, ${PARSER_VERSION}, ${status}, ${tx.json(r.checks as never)}, ${tx.json(pdf.pages)},
                     ${tx.json({ account: r.account, kind: r.kind, proof: !!r.proof, periodStart: r.periodStart, periodEnd: r.periodEnd, opening: r.opening, closing: r.closing, count: r.txns.length })})`;
    // A booking confirmation duplicates a statement row; it is kept as evidence only.
    if (r.proof || !r.account) return;
    const [acct] = await tx`
      insert into accounts (owner, kind, number) values (${file.owner}, ${r.kind}, ${r.account})
      on conflict (owner, number) do update set kind = excluded.kind returning id`;
    await tx`insert into statements (owner, account_id, file_id, period_start, period_end, opening, closing, reconciled)
             values (${file.owner}, ${acct!.id}, ${fileId}, ${r.periodStart ?? null}, ${r.periodEnd ?? null}, ${r.opening}, ${r.closing}, ${r.reconciled})`;
    const seen = new Map<string, number>();
    for (const t of r.txns) {
      const base = [r.account, t.date, t.amount, t.text.toLowerCase().replace(/\s+/g, " ")].join("|");
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      await tx`insert into transactions (owner, account_id, file_id, booking_date, value_date, purchase_date, amount, text, details,
                 counterparty, category_hint, fx, boxes, dedupe_key)
               values (${file.owner}, ${acct!.id}, ${fileId}, ${t.date}, ${t.valueDate ?? null}, ${t.purchaseDate ?? null}, ${t.amount}, ${t.text},
                 ${t.details}, ${counterparty(t.text, t.details)}, ${t.categoryHint ?? null}, ${t.foreign ? tx.json(t.foreign) : null},
                 ${tx.json(t.boxes as never)}, ${base + "|" + n})
               on conflict (owner, dedupe_key) do nothing`;
    }
  });
}
