import { backend } from "@/lib/api";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await backend(`/v1/files/${encodeURIComponent((await params).id)}/reparse`, { method: "POST" });
  return new Response(r.body, { status: r.status, headers: { "content-type": "application/json" } });
}
