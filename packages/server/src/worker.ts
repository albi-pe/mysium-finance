import { connect, jobs, migrate } from "@finance/core";
import { llmLoop } from "./llm-queue";
import { parseFile } from "./parse-job";
import { extractReceipt, matchReceipt, rematchAll } from "./receipts";

const sql = connect();
await migrate(sql);

const cpu: Record<string, (p: any) => Promise<void>> = {
  parse: (p: { fileId: string }) => parseFile(sql, p.fileId),
  receipt_match: (p: { receiptId: string }) => matchReceipt(sql, p.receiptId),
  receipt_rematch: (p: { owner: string }) => rematchAll(sql, p.owner),
};
const llm: Record<string, (p: any) => Promise<void>> = {
  receipt_extract: (p: { fileId: string }) => extractReceipt(sql, p.fileId),
};

let stopping = false;
process.on("SIGTERM", () => (stopping = true));
console.log("[worker] started");

async function cpuLoop() {
  while (!stopping) {
    const job = await jobs.claim(sql, "cpu");
    if (!job) {
      await Bun.sleep(2000);
      continue;
    }
    const t0 = performance.now();
    try {
      const h = cpu[job.kind];
      if (!h) throw new Error(`unknown job kind ${job.kind}`);
      await h(job.payload);
      await jobs.complete(sql, job.id);
      console.log(`[worker] ${job.kind} #${job.id} ok ${Math.round(performance.now() - t0)}ms`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(`[worker] ${job.kind} #${job.id} failed: ${msg}`);
      await jobs.fail(sql, job.id, msg);
    }
  }
}

// Deterministic work never waits for the MacBook: the two loops are independent.
await Promise.all([cpuLoop(), llmLoop(sql, llm, () => stopping)]);
await sql.end();
