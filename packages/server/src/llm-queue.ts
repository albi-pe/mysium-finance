import { jobs, type Sql } from "@finance/core";
import { available, BadOutput, Unavailable } from "./llm";

/** Which model each llm job kind needs; stored on the job so the claim can group by it. */
export const LLM_MODEL_KEY = "model";

/**
 * Claim an llm job, preferring one for the model that is already loaded, so the
 * MacBook drains one model's backlog before swapping weights.
 */
export async function claimLlm(sql: Sql, preferModel: string | undefined): Promise<jobs.Job | undefined> {
  await sql`update jobs set status = 'queued', lease_until = null where status = 'running' and lease_until < now()`;
  const [job] = await sql<jobs.Job[]>`
    update jobs set status = 'running', attempts = attempts + 1, lease_until = now() + interval '15 minutes', updated_at = now()
    where id = (select id from jobs where status = 'queued' and requires = 'llm' and run_after <= now()
                order by (payload->>${LLM_MODEL_KEY} is not distinct from ${preferModel ?? null}) desc, id
                for update skip locked limit 1)
    returning id, kind, payload, attempts`;
  return job;
}

export async function recordSeen(sql: Sql, value: object | null) {
  if (value)
    await sql`insert into kv (key, value) values ('inference', ${sql.json(value as never)})
              on conflict (key) do update set value = excluded.value, updated_at = now()`;
}

/**
 * The llm loop. While no endpoint answers it only polls; nothing is claimed, so
 * an offline MacBook costs no attempts and leaves jobs visibly queued.
 */
export async function llmLoop(sql: Sql, handlers: Record<string, (p: any) => Promise<void>>, stopping: () => boolean) {
  let loaded: string | undefined;
  while (!stopping()) {
    const gate = await available();
    if (!gate) {
      await Bun.sleep(15_000);
      continue;
    }
    await recordSeen(sql, { base: gate.base, models: gate.models, at: new Date().toISOString() });
    const job = await claimLlm(sql, loaded);
    if (!job) {
      await Bun.sleep(5_000);
      continue;
    }
    const t0 = performance.now();
    try {
      const h = handlers[job.kind];
      if (!h) throw new Error(`unknown llm job kind ${job.kind}`);
      await h(job.payload);
      await jobs.complete(sql, job.id);
      loaded = (job.payload as Record<string, string>)[LLM_MODEL_KEY] ?? loaded;
      console.log(`[worker:llm] ${job.kind} #${job.id} ok ${Math.round(performance.now() - t0)}ms`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const free = e instanceof Unavailable;
      console.error(`[worker:llm] ${job.kind} #${job.id} ${free ? "deferred" : "failed"}: ${msg}`);
      await jobs.fail(sql, job.id, msg, !free);
      if (free) await available(true);
      if (e instanceof BadOutput) loaded = undefined;
    }
  }
}
