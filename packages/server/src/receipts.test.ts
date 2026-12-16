import { afterAll, beforeAll, expect, test } from "bun:test";
import { z } from "zod";
import { _reset, available, BadOutput, chatJson, classifyHttp, classifyThrown, parseOutput, Unavailable } from "./llm";
import { checkSum, decide, merchantSimilarity, ReceiptSchema, score, splitAmount, type Candidate } from "./receipts";

const cand = (o: Partial<Candidate>): Candidate => ({
  id: "t",
  booking_date: "2026-11-03",
  purchase_date: null,
  amount: -8450,
  counterparty: "COOP PRONTO BERN",
  text: "APPLE PAY",
  fx: null,
  ...o,
});
const receipt = { merchant: "Coop Pronto Bern", date: "2026-11-02", total: 8450, currency: "CHF" };

test("score: exact amount, next-day booking, same merchant is strong", () => {
  expect(score(receipt, cand({}))).toBeGreaterThan(0.9);
});

test("score: wrong amount, booking before the receipt, or >5 days later is impossible", () => {
  expect(score(receipt, cand({ amount: -8455 }))).toBe(0);
  expect(score(receipt, cand({ booking_date: "2026-11-01" }))).toBe(0);
  expect(score(receipt, cand({ booking_date: "2026-11-09" }))).toBe(0);
  expect(score(receipt, cand({ amount: 8450 }))).toBe(0);
});

test("score: a card purchase date counts, and foreign currency matches on the original amount", () => {
  const eur = { ...receipt, currency: "EUR", total: 7485 };
  expect(score(eur, cand({ purchase_date: "2026-11-02", booking_date: "2026-11-04", amount: -7536, fx: { currency: "EUR", amount: 7485 } }))).toBeGreaterThan(0.9);
  expect(score(eur, cand({ amount: -7536 }))).toBeGreaterThan(0); // ±2 % without FX detail
  expect(score(eur, cand({ amount: -8000 }))).toBe(0);
});

test("merchant similarity ignores store numbers and payment labels", () => {
  expect(merchantSimilarity("Coop Pronto", "Coop-1997 Bern Pronto")).toBe(1);
  expect(merchantSimilarity("Migros", "APPLE PAY KAUF COOP")).toBe(0);
});

test("decide: one strong candidate links; two close ones are ambiguous", () => {
  const a = cand({ id: "a" });
  const b = cand({ id: "b", counterparty: "SBB", booking_date: "2026-11-06" });
  expect(decide([{ c: a, s: 0.95 }, { c: b, s: 0.6 }]).link?.id).toBe("a");
  expect(decide([{ c: a, s: 0.9 }, { c: b, s: 0.85 }]).status).toBe("ambiguous");
  expect(decide([{ c: a, s: 0.6 }]).status).toBe("ambiguous");
  expect(decide([]).status).toBe("unmatched");
});

test("splitAmount sums exactly and puts the remainder on the largest part", () => {
  const parts = splitAmount(-8451, [2340, 6110]);
  expect(parts.reduce((a, b) => a + b, 0)).toBe(-8451);
  expect(parts[1]).toBe(-6111);
  expect(splitAmount(-1000, [1, 1, 1]).reduce((a, b) => a + b, 0)).toBe(-1000);
  expect(splitAmount(-500, [0])).toEqual([-500]);
});

test("checkSum allows cash rounding only", () => {
  const e = (amounts: number[], total: number) =>
    ReceiptSchema.parse({ merchant: "x", date: "2026-11-02", currency: "CHF", total, payment: null,
      items: amounts.map((amount) => ({ text: "i", qty: null, amount, category: "groceries", line: null, bbox: null })) });
  expect(checkSum(e([23.4, 61.1], 84.5)).ok).toBe(true);
  expect(checkSum(e([23.42, 61.1], 84.5)).ok).toBe(true); // 2 Rp. rounding
  expect(checkSum(e([23.4, 60.1], 84.5)).ok).toBe(false);
  expect(checkSum(e([], 0)).ok).toBe(false);
});

test("error classification: memory ceiling and gateway errors defer, others spend an attempt", () => {
  const ceiling = "Model 'X' (22.23GB) does not fit under the dynamic memory ceiling (20.48GB).";
  expect(classifyHttp(500, ceiling)).toBeInstanceOf(Unavailable);
  expect(classifyHttp(503, "")).toBeInstanceOf(Unavailable);
  // oQ*e builds need "Trust Remote Code" on the Mac: a setting there, not a bad job.
  expect(classifyHttp(409, "Model X failed to load: … contains custom code")).toBeInstanceOf(Unavailable);
  expect(classifyHttp(400, "bad request")).not.toBeInstanceOf(Unavailable);
  expect(classifyThrown(new TypeError("Unable to connect"))).toBeInstanceOf(Unavailable);
  expect(classifyThrown(new BadOutput("x"))).toBeInstanceOf(BadOutput);
});

test("parseOutput tolerates thinking and fences, rejects schema mismatches", () => {
  const S = z.object({ a: z.number() });
  expect(parseOutput(S, '<think>hmm {"a": 2}</think>```json\n{"a": 1}\n```')).toEqual({ a: 1 });
  expect(() => parseOutput(S, '{"a": "x"}')).toThrow(BadOutput);
  expect(() => parseOutput(S, "no json")).toThrow(BadOutput);
});

// ── mock OpenAI-compatible server ────────────────────────────────────────────
let server: ReturnType<typeof Bun.serve>;
let mode: "ok" | "ceiling" = "ok";
let lastBody: any;
beforeAll(() => {
  server = Bun.serve({
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      if (req.headers.get("authorization") !== "Bearer test-key") return new Response("no", { status: 401 });
      if (url.pathname === "/v1/models") return Response.json({ data: [{ id: "vlm" }] });
      lastBody = await req.json();
      if (mode === "ceiling")
        return Response.json({ error: { message: "does not fit under the dynamic memory ceiling" } }, { status: 500 });
      const content = JSON.stringify({ merchant: "Coop Pronto", date: "2026-11-02", currency: "CHF", total: 84.5, payment: "Visa",
        items: [{ text: "Milch", qty: 1, amount: 23.4, category: "groceries", line: null, bbox: [100, 200, 900, 230] },
                { text: "Bleifrei 95", qty: 33.2, amount: 61.1, category: "fuel", line: null, bbox: [100, 240, 900, 270] }] });
      return Response.json({ choices: [{ message: { content } }] });
    },
  });
  Bun.write("/tmp/omlx-test-key", "test-key\n");
  process.env.OMLX_API_KEY_FILE = "/tmp/omlx-test-key";
  process.env.OMLX_BASE_URLS = `http://127.0.0.1:1,http://127.0.0.1:${server.port}`;
  _reset();
});
afterAll(() => server.stop(true));

test("mock e2e: gate falls through to the second base; a receipt round-trips through the schema", async () => {
  const g = await available(true);
  expect(g?.base).toBe(`http://127.0.0.1:${server.port}`);
  expect(g?.models).toEqual(["vlm"]);
  const r = await chatJson({ model: "vlm", system: "s", user: "u", schema: ReceiptSchema, name: "receipt" });
  expect(checkSum(r).ok).toBe(true);
  expect(lastBody.response_format.type).toBe("json_schema");
  expect(lastBody.response_format.json_schema.schema.properties.items).toBeDefined();
});

test("mock e2e: the memory-ceiling refusal surfaces as Unavailable", async () => {
  mode = "ceiling";
  await expect(chatJson({ model: "vlm", system: "s", user: "u", schema: ReceiptSchema, name: "receipt" })).rejects.toBeInstanceOf(Unavailable);
  mode = "ok";
});
