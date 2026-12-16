import { wordLines, type PdfText, type Word } from "../pdf";
import { box, check, decimal, evidence, isoDate, joinThousands, rappen, text, type Check, type ParsedEvidence } from "./common";

type Col = "credit" | "debit" | "saldo";

/** Split a line into label and per-column amounts, by the header's right edges. */
function cells(line: Word[], cols: { name: Col; x1: number }[], firstX: number) {
  const out: Partial<Record<Col, number>> = {};
  const label: Word[] = [];
  for (const w of joinThousands(line)) {
    const r = rappen(w.text);
    if (r === undefined || w.x0 < firstX) {
      label.push(w);
      continue;
    }
    const c = cols.reduce((a, b) => (Math.abs(b.x1 - w.x1) < Math.abs(a.x1 - w.x1) ? b : a));
    out[c.name] = r;
  }
  return { label: text(label), ...out };
}

function header(ls: Word[][]) {
  const i = ls.findIndex((l) => /^Datum\b.*(Gutschrift|Lastschrift)/.test(text(l)));
  const h = ls[i] ?? [];
  const find = (re: RegExp) => h.find((w) => re.test(w.text));
  const cols: { name: Col; x1: number }[] = [];
  const g = find(/^Gutschrift/);
  const d = find(/^Lastschrift/);
  // "Saldo zu Ihren Gunsten" on card accounts: the column is the whole phrase.
  const sIdx = h.findIndex((w) => /^Saldo/.test(w.text));
  if (g) cols.push({ name: "credit", x1: g.x1 });
  if (d) cols.push({ name: "debit", x1: d.x1 });
  if (sIdx >= 0) cols.push({ name: "saldo", x1: h.at(-1)!.x1 });
  return { i, cols, firstX: Math.min(...cols.map((c) => c.x1)) - 90 };
}

/**
 * Year-end interest and fee closing for an account (`TAX_*`). The net interest
 * is also booked in the monthly statement (ZINSABSCHLUSS), so this is evidence.
 */
export function parseTax(pdf: PdfText): ParsedEvidence {
  const ls = wordLines(pdf.words);
  const { i, cols, firstX } = header(ls);
  const rows = ls.slice(i + 1).map((l) => ({ l, ...cells(l, cols, firstX) }));
  const before = rows.find((r) => /Kontostand$/.test(r.label));
  const after = rows.find((r) => /Kontostand nach Zinsabschluss/.test(r.label));
  const brutto = rows.find((r) => /^Bruttozins/.test(r.label));
  const zins = rows.find((r) => /^Zins$/.test(r.label));
  const vst = rows.find((r) => /^Verrechnungssteuer/.test(r.label));
  const netto = rows.find((r) => /^Nettozins/.test(r.label));
  const feeTotal = ls.map((l) => joinThousands(l)).find((l) => /^Total Gebühren/.test(text(l)));
  const fees = feeTotal ? rappen(feeTotal.at(-1)!.text) ?? 0 : 0;
  const net = netto?.credit ?? 0;
  const date = isoDate(/(\d{2}\.\d{2}\.\d{4})/.exec(before?.label ?? "")?.[1] ?? "");
  const checks: Check[] = [
    check("balances found", 1, before?.saldo !== undefined && after?.saldo !== undefined ? 1 : 0),
    check("balance before + net interest = balance after", after?.saldo ?? -1, (before?.saldo ?? 0) + net),
    check("gross credit − gross debit = interest", zins?.credit ?? 0, (brutto?.credit ?? 0) - (brutto?.debit ?? 0)),
    check("interest − withholding tax = net interest", net, (zins?.credit ?? 0) - (vst?.debit ?? 0)),
  ];
  const iban = /IBAN\s*(CH[\d ]+)/.exec(ls.map(text).find((t) => /^IBAN/.test(t)) ?? "")?.[1]?.replace(/\s/g, "");
  return evidence("tax_interest", checks, {
    date,
    account: iban,
    fields: {
      grossInterest: brutto?.credit ?? 0,
      debitInterest: brutto?.debit ?? 0,
      withholdingTax: vst?.debit ?? 0,
      netInterest: net,
      fees,
      balance: after?.saldo ?? 0,
    },
    boxes: [netto, after].filter((r): r is NonNullable<typeof r> => !!r).map((r) => ({ label: r.label, box: box(r.l) })),
  });
}

/**
 * Card account interest closing (`KK_Zinsabschluss_*`). Any interest charged
 * appears on the card bill, so this is evidence: the rate and the amount.
 */
export function parseKkInterest(pdf: PdfText): ParsedEvidence {
  const ls = wordLines(pdf.words);
  const { i, cols, firstX } = header(ls);
  const rows = ls.slice(i + 1).map((l) => ({ l, ...cells(l, cols, firstX) }));
  const balance = rows.find((r) => /Kontostand/.test(r.label));
  const rateRow = rows.find((r) => /\d+,?\d*%/.test(r.label));
  const rate = decimal(/(\d+(?:,\d+)?)%/.exec(rateRow?.label ?? "")?.[1] ?? "");
  const interest = rateRow?.debit ?? rateRow?.credit;
  const account = /Kartenkonto\s+([\d ]{12,})/.exec(ls.map(text).find((t) => /^Kartenkonto\s+\d/.test(t)) ?? "")?.[1]?.replace(/\s/g, "");
  const checks = [
    check("balance found", 1, balance?.saldo !== undefined ? 1 : 0),
    check("interest line found", 1, interest !== undefined && rate !== undefined ? 1 : 0),
  ];
  return evidence("kk_interest", checks, {
    date: isoDate(/(\d{2}\.\d{2}\.\d{4})/.exec(balance?.label ?? "")?.[1] ?? ""),
    account,
    fields: { rate: rate ?? 0, interest: interest ?? 0, balance: balance?.saldo ?? 0 },
    boxes: rateRow ? [{ label: "interest", box: box(rateRow.l) }] : [],
  });
}
