import { backend } from "@/lib/api";

export async function POST(req: Request) {
  const r = await backend("/v1/tokens", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: await req.text(),
  });
  return new Response(r.body, { status: r.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
