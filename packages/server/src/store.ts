import { mkdir } from "node:fs/promises";

/** Originals are kept forever, content-addressed: <root>/<ab>/<sha256>. */
export const FILES_DIR = process.env.FINANCE_FILES_DIR ?? "/data/files";

export const pathOf = (sha: string) => `${FILES_DIR}/${sha.slice(0, 2)}/${sha}`;

export async function put(bytes: Uint8Array): Promise<string> {
  const sha = new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
  const p = pathOf(sha);
  if (!(await Bun.file(p).exists())) {
    await mkdir(`${FILES_DIR}/${sha.slice(0, 2)}`, { recursive: true });
    await Bun.write(p, bytes);
  }
  return sha;
}
