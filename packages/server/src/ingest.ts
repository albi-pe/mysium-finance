import { jobs, kindFromName, type Sql } from "@finance/core";
import { unzipSync } from "fflate";
import { config } from "./llm";
import { put } from "./store";

const ACCEPT = /\.(pdf|jpe?g|png|heic|webp)$/i;
const MIME: Record<string, string> = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", heic: "image/heic", webp: "image/webp" };

export interface Ingested {
  name: string;
  id?: string;
  duplicate?: boolean;
  skipped?: string;
}

/** Store an upload (a ZIP is expanded) and queue a parse for each new file. */
export async function ingest(sql: Sql, owner: string, name: string, bytes: Uint8Array): Promise<Ingested[]> {
  if (/\.zip$/i.test(name) || (bytes[0] === 0x50 && bytes[1] === 0x4b)) {
    const entries = unzipSync(bytes, { filter: (f) => ACCEPT.test(f.name) && !f.name.startsWith("__MACOSX") });
    const out: Ingested[] = [];
    for (const [n, b] of Object.entries(entries)) out.push(...(await ingest(sql, owner, n.replace(/^.*\//, ""), b)));
    return out;
  }
  if (!ACCEPT.test(name)) return [{ name, skipped: "not a PDF, image or ZIP" }];
  const sha = await put(bytes);
  const ext = name.split(".").pop()!.toLowerCase();
  // A PDF without a PostFinance prefix is taken for a receipt; images always are.
  const known = ext === "pdf" ? kindFromName(name) : "unknown";
  const kind = known === "unknown" ? "receipt" : known;
  const [row] = await sql`
    insert into files (owner, sha256, name, mime, size, kind)
    values (${owner}, ${sha}, ${name}, ${MIME[ext] ?? "application/octet-stream"}, ${bytes.length}, ${kind})
    on conflict (owner, sha256) do nothing returning id`;
  if (!row) return [{ name, duplicate: true }];
  if (kind === "receipt") {
    const model = ext === "pdf" ? config().text : config().vision;
    await jobs.enqueue(sql, "receipt_extract", { fileId: row.id, model }, "llm");
  } else await jobs.enqueue(sql, "parse", { fileId: row.id });
  return [{ name, id: row.id as string }];
}
