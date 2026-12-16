import { readFile } from "node:fs/promises";
import { auth } from "@/auth";
import { SHORTCUT_PATH } from "@/lib/shortcut";

export async function GET() {
  if (!(await auth())?.username) return new Response("unauthorized", { status: 401 });
  try {
    return new Response(await readFile(SHORTCUT_PATH), {
      headers: { "content-type": "application/octet-stream", "content-disposition": 'attachment; filename="Mysium Finance.shortcut"' },
    });
  } catch {
    return new Response("no signed shortcut on this server", { status: 404 });
  }
}
