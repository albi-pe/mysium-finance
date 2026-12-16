import { existsSync } from "node:fs";
import { join } from "node:path";
import { backendJson } from "@/lib/api";
import { Tokens, type Token } from "./tokens";

export const metadata = { title: "Settings" };

const SIGNED = "shortcut/mysium-finance.shortcut";

export default async function Settings() {
  const { tokens } = await backendJson<{ tokens: Token[] }>("/v1/tokens");
  const signed = existsSync(join(process.cwd(), "public", SIGNED));
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Settings</h1>

      <section className="space-y-3 rounded-xl border border-border bg-card p-4">
        <h2 className="font-medium">Share from iPhone</h2>
        <p className="text-sm text-muted-foreground">
          The Mysium Finance shortcut appears in the share sheet for PDFs and photos and uploads them here. Each
          device gets its own token, which only allows uploading and can be revoked below.
        </p>
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          <li>Create a token below and copy it. It is shown once.</li>
          <li>
            {signed ? (
              <a href={`/${SIGNED}`} className="text-brand-ink underline">
                Add the shortcut
              </a>
            ) : (
              <span>Add the shortcut (not yet signed, see below)</span>
            )}{" "}
            and paste the token when it asks.
          </li>
          <li>In any app, tap Share, then Mysium Finance.</li>
        </ol>
        {!signed && (
          <p className="rounded-lg bg-warning/15 p-3 text-sm">
            iOS only imports signed shortcuts. On the Mac, run <code>scripts/sign-shortcut.sh</code>, then
            commit the signed file it writes to <code>public/shortcut/</code>.
          </p>
        )}
      </section>

      <Tokens initial={tokens} />
    </div>
  );
}
