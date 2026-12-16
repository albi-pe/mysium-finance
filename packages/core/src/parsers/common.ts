import type { Word } from "../pdf";

export interface Box {
  page: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** A booking as parsed, amounts in Rappen; negative = money out. */
export interface ParsedTxn {
  date: string; // ISO booking date
  valueDate?: string;
  purchaseDate?: string;
  amount: number;
  currency: "CHF";
  text: string;
  details: string[];
  categoryHint?: string;
  foreign?: { currency: string; amount: number; rate?: number; fee?: number };
  boxes: Box[];
}

export interface Check {
  name: string;
  expected: number;
  actual: number;
  ok: boolean;
}

export interface ParsedStatement {
  kind: "account" | "card";
  /** A single-booking confirmation (Buchungsnachweis), not a statement. */
  proof?: boolean;
  account: string;
  periodStart?: string;
  periodEnd?: string;
  opening: number;
  closing: number;
  txns: ParsedTxn[];
  checks: Check[];
  reconciled: boolean;
}

export const DATE = /^(\d{2})\.(\d{2})\.(\d{2}|\d{4})$/;

export function isoDate(s: string): string | undefined {
  const m = DATE.exec(s.replace(/\s+/g, ""));
  if (!m) return undefined;
  const y = m[3]!.length === 2 ? `20${m[3]}` : m[3];
  return `${y}-${m[2]}-${m[1]}`;
}

/** "1'234.50", "1 234.50", "-200.00" → Rappen. */
export function rappen(s: string): number | undefined {
  const t = s.replace(/['’\s]/g, "");
  if (!/^-?\d+\.\d{2}$/.test(t)) return undefined;
  const neg = t.startsWith("-");
  const [f, c] = t.replace("-", "").split(".");
  const v = Number(f) * 100 + Number(c);
  return neg ? -v : v;
}

export const box = (ws: Word[]): Box => ({
  page: ws[0]!.page,
  x0: Math.min(...ws.map((w) => w.x0)),
  y0: Math.min(...ws.map((w) => w.y0)),
  x1: Math.max(...ws.map((w) => w.x1)),
  y1: Math.max(...ws.map((w) => w.y1)),
});

export const text = (ws: Word[]) => ws.map((w) => w.text).join(" ").replace(/\s+/g, " ").trim();

export const check = (name: string, expected: number, actual: number): Check => ({
  name,
  expected,
  actual,
  ok: expected === actual,
});

export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
