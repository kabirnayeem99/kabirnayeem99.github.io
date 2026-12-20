import { computeLegacyBuildTimestamp } from "../lib/build-timestamp";
import SERVICE_WORKER from "../sw/service-worker.ts?worker-script";
import { PRECACHE_URLS } from "../sw/precache-urls.ts";
import { versioned } from "../lib/asset-version";

export function GET(): Response {
  const { iso } = computeLegacyBuildTimestamp();
  const version = iso.replace(/\D/g, "").slice(0, 14);
  // The worker (src/sw/service-worker.ts) names its caches after this build's version, and
  // precaches each file under the content-versioned URL the pages ask for.
  const assetVersions = Object.fromEntries(
    PRECACHE_URLS.filter((url) => url.startsWith("/assets/") && !url.startsWith("/assets/data/")).map((url) => [
      url,
      versioned(url),
    ]),
  );
  const content = `const CACHE_VERSION = ${JSON.stringify(version)};\nconst ASSET_VERSIONS = ${JSON.stringify(assetVersions)};\n${SERVICE_WORKER}\n`;

  return new Response(content, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
    },
  });
}
