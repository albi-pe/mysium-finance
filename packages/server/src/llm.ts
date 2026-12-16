import { z } from "zod";

/**
 * The only module that knows inference is oMLX. Any OpenAI-compatible server
 * works: base URLs, key and model names all come from the environment.
 */
export class Unavailable extends Error {
  override name = "Unavailable";
}
export class BadOutput extends Error {
  override name = "BadOutput";
}

const env = (k: string) => process.env[k]?.trim() || undefined;
export const config = () => ({
  bases: (env("OMLX_BASE_URLS") ?? "").split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean),
  keyFile: env("OMLX_API_KEY_FILE"),
  vision: env("OMLX_MODEL_VISION") ?? "",
  text: env("OMLX_MODEL_TEXT") ?? env("OMLX_MODEL_VISION") ?? "",
});

let key: string | undefined;
async function apiKey() {
  const f = config().keyFile;
  if (key === undefined) key = f ? (await Bun.file(f).text()).trim() : "";
  return key;
}

/** Errors that mean "the MacBook is not ready", not "this job is bad". */
const UNAVAILABLE_BODY = /does not fit under the dynamic memory ceiling|failed to load|model is loading|server is busy|overloaded/i;

export function classifyHttp(status: number, body: string): Error {
  if (UNAVAILABLE_BODY.test(body) || [429, 502, 503, 504].includes(status))
    return new Unavailable(`HTTP ${status}: ${body.slice(0, 200)}`);
  return new Error(`HTTP ${status}: ${body.slice(0, 200)}`);
}

/** fetch rejects on refused connections, DNS failures and our own timeouts: all unavailability. */
export function classifyThrown(e: unknown): Error {
  if (e instanceof Unavailable || e instanceof BadOutput) return e;
  return new Unavailable(e instanceof Error ? `${e.name}: ${e.message}` : String(e));
}

export interface Gate {
  base: string;
  models: string[];
}
let gate: { at: number; value: Gate | undefined } | undefined;

/** Which base answers, and with which models; cached 30 s. */
export async function available(force = false): Promise<Gate | undefined> {
  if (!force && gate && Date.now() - gate.at < 30_000) return gate.value;
  let value: Gate | undefined;
  for (const base of config().bases) {
    try {
      const r = await fetch(`${base}/v1/models`, {
        headers: { authorization: `Bearer ${await apiKey()}` },
        signal: AbortSignal.timeout(5000),
      });
      if (!r.ok) continue;
      const body = (await r.json()) as { data?: { id: string }[] };
      value = { base, models: (body.data ?? []).map((m) => m.id) };
      break;
    } catch {
      // try the next base
    }
  }
  gate = { at: Date.now(), value };
  return value;
}

export type Content =
  | string
  | ({ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } })[];

/** One chat completion constrained to `schema`, validated with zod. */
export async function chatJson<S extends z.ZodType>(opts: {
  model: string;
  system: string;
  user: Content;
  schema: S;
  name: string;
  maxTokens?: number;
  timeoutMs?: number;
}): Promise<z.infer<S>> {
  const g = await available();
  if (!g) throw new Unavailable("no inference endpoint answers");
  let r: Response;
  try {
    r = await fetch(`${g.base}/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${await apiKey()}` },
      signal: AbortSignal.timeout(opts.timeoutMs ?? 300_000),
      body: JSON.stringify({
        model: opts.model,
        temperature: 0,
        max_tokens: opts.maxTokens ?? 6000,
        messages: [
          { role: "system", content: opts.system },
          { role: "user", content: opts.user },
        ],
        response_format: {
          type: "json_schema",
          json_schema: { name: opts.name, strict: true, schema: z.toJSONSchema(opts.schema) },
        },
      }),
    });
  } catch (e) {
    gate = undefined;
    throw classifyThrown(e);
  }
  const text = await r.text();
  if (!r.ok) throw classifyHttp(r.status, text);
  type Choice = { finish_reason?: string; message?: { content?: string | null; reasoning_content?: string | null } };
  let choice: Choice | undefined;
  try {
    choice = (JSON.parse(text) as { choices: Choice[] }).choices[0];
  } catch {
    throw new BadOutput(`unreadable completion: ${text.slice(0, 200)}`);
  }
  const content = choice?.message?.content;
  // A reasoning model can spend the whole budget thinking and return no answer at all.
  if (typeof content !== "string" || !content.trim())
    throw new BadOutput(`no answer (finish_reason ${choice?.finish_reason ?? "?"}, ${choice?.message?.reasoning_content?.length ?? 0} chars of reasoning)`);
  return parseOutput(opts.schema, content);
}

/** Models sometimes think first or fence the JSON; take the outermost object. */
export function parseOutput<S extends z.ZodType>(schema: S, content: string): z.infer<S> {
  const s = content.replace(/<think>[\s\S]*?<\/think>/g, "");
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  if (start < 0 || end < start) throw new BadOutput(`no JSON object in output: ${s.slice(0, 200)}`);
  let raw: unknown;
  try {
    raw = JSON.parse(s.slice(start, end + 1));
  } catch {
    throw new BadOutput(`invalid JSON: ${s.slice(start, start + 200)}`);
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new BadOutput(`schema mismatch: ${parsed.error.message.slice(0, 300)}`);
  return parsed.data;
}

/** Reset cached state; for tests. */
export function _reset() {
  gate = undefined;
  key = undefined;
}
