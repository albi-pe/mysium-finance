import { backend } from "@/lib/api";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await backend(`/v1/tokens/${encodeURIComponent((await params).id)}`, { method: "DELETE" });
  return new Response(r.body, { status: r.status, headers: { "content-type": "application/json" } });
}
