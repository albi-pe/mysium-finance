import type { PdfText } from "../pdf";
import type { ParsedDoc } from "./common";
import { parseCamt053 } from "./camt053";
import { parseCre } from "./cre";
import { parseDep } from "./dep";
import { parseKk } from "./kk";
import { parseRep } from "./rep";
import { parseKkInterest, parseTax } from "./tax";

export * from "./common";
export { parseCamt053 };
export { decodeXml, MAX_XML_BYTES } from "./xml";
/**
 * 4: ISO 20022 camt.053 XML statements (3 was an unreleased step of the same change).
 * 2: fund, interest and payment-confirmation documents; overprinted glyphs merged.
 */
export const PARSER_VERSION = 4;

export type DocKind = "rep" | "kk" | "dep" | "tax" | "kk_interest" | "cre" | "camt053" | "unknown";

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

export const parsers: Record<Exclude<DocKind, "unknown" | "camt053">, (pdf: PdfText) => ParsedDoc> = {
  rep: parseRep,
  kk: parseKk,
  dep: parseDep,
  tax: parseTax,
  kk_interest: parseKkInterest,
  cre: parseCre,
};

export const parse = (kind: DocKind, pdf: PdfText): ParsedDoc | undefined =>
  kind === "unknown" || kind === "camt053" ? undefined : parsers[kind](pdf);
