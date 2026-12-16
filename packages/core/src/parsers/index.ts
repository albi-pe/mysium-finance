import type { PdfText } from "../pdf";
import { parseKk } from "./kk";
import { parseRep } from "./rep";

export * from "./common";
export const PARSER_VERSION = 1;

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

export const parsers = { rep: parseRep, kk: parseKk } as const;
export const parse = (kind: DocKind, pdf: PdfText) =>
  kind in parsers ? parsers[kind as keyof typeof parsers](pdf) : undefined;
