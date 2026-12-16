import postgres from "postgres";
import { readdir } from "node:fs/promises";

export type Sql = postgres.Sql;

export function connect(url = process.env.DATABASE_URL): Sql {
  if (!url) throw new Error("DATABASE_URL is not set");
  const pwFile = process.env.DATABASE_PASSWORD_FILE;
  const password = pwFile ? require("node:fs").readFileSync(pwFile, "utf8").trim() : undefined;
  return postgres(url, { max: 5, password, transform: { undefined: null } });
}

/** Apply migrations/*.sql in name order, each once, under an advisory lock. */
export async function migrate(sql: Sql) {
  const dir = new URL("./migrations/", import.meta.url).pathname;
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(424242)`;
    await tx`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
    const done = new Set((await tx`select name from schema_migrations`).map((r) => r.name as string));
    for (const f of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
      if (done.has(f)) continue;
      await tx.unsafe(await Bun.file(dir + f).text());
      await tx`insert into schema_migrations (name) values (${f})`;
      console.log(`[db] applied ${f}`);
    }
  });
}
