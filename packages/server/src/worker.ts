import { connect, jobs, migrate } from "@finance/core";
import { parseFile } from "./parse-job";

const sql = connect();
await migrate(sql);

const handlers: Record<string, (p: any) => Promise<void>> = {
  parse: (p: { fileId: string }) => parseFile(sql, p.fileId),
};

let stopping = false;
process.on("SIGTERM", () => (stopping = true));
console.log("[worker] started");

while (!stopping) {
  const job = await jobs.claim(sql, "cpu");
  if (!job) {
    await Bun.sleep(2000);
    continue;
  }
  const t0 = performance.now();
  try {
    const h = handlers[job.kind];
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
await sql.end();
