// Content-versioned URLs for files in public/ that keep their names from build to build
// (stylesheets, fonts, drawings). A changed file gets a new URL, so neither the browser's
// HTTP cache nor the service worker can hand back the old one, and an unchanged file keeps
// its URL and stays cached. Build-time only: it reads the files from disk.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const PUBLIC_DIR = join(process.cwd(), "public");
const versions = new Map<string, string>();

/** The first 6 hex digits of the SHA-256 of some bytes: plenty to tell one build's file from the next. */
function contentVersion(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex").slice(0, 6);
}

/**
 * A site path, "/assets/…" or "assets/…", with `?v=` and its file's content version; the path
 * as given when there is no such file in public/.
 */
export function versioned(path: string): string {
  const known = versions.get(path);
  if (known !== undefined) return known;
  let result = path;
  try {
    result = `${path}?v=${contentVersion(readFileSync(join(PUBLIC_DIR, path.replace(/^\//, ""))))}`;
  } catch {
    // Not a file in public/ (or not built yet): leave the URL alone.
  }
  versions.set(path, result);
  return result;
}
