import { computeLegacyBuildTimestamp } from "./build-timestamp";
import { loadIndexPageContent } from "./index-content";
import { ALL_PAGE_IDS, DEFAULT_LANG, LANGS, type Lang } from "./locale-config";

type SitemapPriority = "1.0" | "0.8" | "0.7" | "0.6";

interface SitemapEntry {
  readonly href: string;
  readonly priority: SitemapPriority;
  /** The same page in every language, plus x-default (English): hreflang links in the sitemap. */
  readonly alternates?: readonly { readonly hrefLang: string; readonly href: string }[];
}

/** A route's public URL, as the page's canonical link spells it: the English home is the site root. */
function pageUrl(baseUrl: string, route: string): string {
  return route === "index.html" ? `${baseUrl}/` : `${baseUrl}/${route}`;
}

export interface SeoFileContext {
  readonly baseUrl: string;
  readonly lastModifiedDate: string;
  readonly sitemapEntries: readonly SitemapEntry[];
}

const DEFAULT_PRIORITY_BY_LANG: Readonly<Record<Lang, SitemapPriority>> = {
  en: "0.8",
  bn: "0.7",
  ar: "0.6",
  ur: "0.6",
};

function buildLastModifiedDate(): string {
  const timestamp = computeLegacyBuildTimestamp();
  const [datePart] = timestamp.iso.split("T");
  if (datePart === undefined) {
    throw new Error("Missing date part in build timestamp");
  }
  return datePart;
}

export function buildSeoFileContext(): SeoFileContext {
  const indexPage = loadIndexPageContent(DEFAULT_LANG);
  const baseUrl = indexPage.site.baseUrl;
  const routes = indexPage.routes;
  const sitemapEntries: SitemapEntry[] = [];

  // Every page in every language, each listing all its language versions.
  for (const pageId of ALL_PAGE_IDS) {
    const pageRoutes = routes[pageId];
    const alternates = [
      ...LANGS.map((lang) => ({ hrefLang: lang, href: pageUrl(baseUrl, pageRoutes[lang]) })),
      { hrefLang: "x-default", href: pageUrl(baseUrl, pageRoutes[DEFAULT_LANG]) },
    ];
    for (const lang of LANGS) {
      sitemapEntries.push({
        href: pageUrl(baseUrl, pageRoutes[lang]),
        priority: pageId === "index" && lang === DEFAULT_LANG ? "1.0" : DEFAULT_PRIORITY_BY_LANG[lang],
        alternates,
      });
    }
  }

  sitemapEntries.push(
    { href: `${baseUrl}/llms.txt`, priority: "0.7" },
    { href: `${baseUrl}/index.md`, priority: "0.7" },
    { href: `${baseUrl}/work.md`, priority: "0.6" },
    { href: `${baseUrl}/project.md`, priority: "0.6" },
    { href: `${baseUrl}/blog.md`, priority: "0.6" },
    { href: `${baseUrl}/stats.md`, priority: "0.6" },
    { href: `${baseUrl}/docs/api`, priority: "0.7" },
    { href: `${baseUrl}/docs/api.json`, priority: "0.6" },
    { href: `${baseUrl}/.well-known/api-catalog`, priority: "0.6" },
    { href: `${baseUrl}/.well-known/mcp/server-card.json`, priority: "0.6" },
    { href: `${baseUrl}/llms-full.txt`, priority: "0.6" },
    { href: `${baseUrl}/.well-known/agent-skills.json`, priority: "0.6" },
    { href: `${baseUrl}/.well-known/agent-card.json`, priority: "0.6" },
  );

  return {
    baseUrl,
    lastModifiedDate: buildLastModifiedDate(),
    sitemapEntries,
  };
}
