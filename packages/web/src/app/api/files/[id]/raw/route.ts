import { backend } from "@/lib/api";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await backend(`/v1/files/${encodeURIComponent((await params).id)}/raw`);
  return new Response(r.body, {
    status: r.status,
    headers: { "content-type": r.headers.get("content-type") ?? "application/octet-stream", "cache-control": "private, max-age=3600" },
  });
}
