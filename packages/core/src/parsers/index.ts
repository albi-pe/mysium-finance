import type { PdfText } from "../pdf";
import type { ParsedDoc } from "./common";
import { parseCre } from "./cre";
import { parseDep } from "./dep";
import { parseKk } from "./kk";
import { parseRep } from "./rep";
import { parseKkInterest, parseTax } from "./tax";

export * from "./common";
/**
 * 2: fund, interest and payment-confirmation documents; overprinted glyphs merged.
 * 3: a document kind with no parser (a photo, a scan) yields no parse instead of throwing.
 *    Parser output is unchanged; the bump only marks earlier parses as outdated.
 */
export const PARSER_VERSION = 3;

export type DocKind = "rep" | "kk" | "dep" | "tax" | "kk_interest" | "cre" | "unknown";

/** Classify by PostFinance's filename prefix; content fallback comes with the worker. */
export function kindFromName(name: string): DocKind {
  const n = name.replace(/^.*\//, "");
  if (n.startsWith("REP_")) return "rep";
  if (n.startsWith("KK_Abrechnung")) return "kk";
  if (n.startsWith("KK_Zinsabschluss")) return "kk_interest";
  if (n.startsWith("DEP_")) return "dep";
  if (n.startsWith("TAX_")) return "tax";
  if (n.startsWith("CRE_")) return "cre";
  return "unknown";
}

export const parsers: Record<Exclude<DocKind, "unknown">, (pdf: PdfText) => ParsedDoc> = {
  rep: parseRep,
  kk: parseKk,
  dep: parseDep,
  tax: parseTax,
  kk_interest: parseKkInterest,
  cre: parseCre,
};

/**
 * Run the parser for a stored file's kind. `kind` comes from the database and may name a type
 * that has no parser (photos are stored as 'receipt'); those return undefined and go to review.
 */
export const parse = (kind: string, pdf: PdfText): ParsedDoc | undefined =>
  Object.hasOwn(parsers, kind) ? parsers[kind as keyof typeof parsers](pdf) : undefined;
