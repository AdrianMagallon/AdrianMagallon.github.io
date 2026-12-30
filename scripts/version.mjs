// The ?v= tags on styles and scripts. They change when those files do, so
// browsers don't mix files saved from an earlier visit with new ones.

import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";

// A short code that changes whenever any style or script does.
export async function assetVersion(root) {
  const listed = await Promise.all(["css", "js", "js/shared", "chip"].map(async (dir) =>
    (await readdir(path.join(root, dir))).filter((f) => /\.(js|css)$/.test(f)).map((f) => `${dir}/${f}`)
  ));
  const hash = createHash("sha256");
  for (const file of listed.flat().sort()) {
    hash.update(await readFile(path.join(root, file)));
  }
  return hash.digest("hex").slice(0, 8);
}

export function stampVersion(html, version) {
  return html.replace(/\?v=[0-9a-f]{8}/g, `?v=${version}`);
}
