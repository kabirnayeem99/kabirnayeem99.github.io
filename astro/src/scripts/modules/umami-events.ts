// Counts a few clicks in Umami: the nav to work, projects and stats, articles, social links,
// books and a change of language. Kept to clicks, so it stays small on every page; on any
// other host (a preview, localhost) nothing is sent.
import { isProductionHostMatch, readExpectedSiteHostname } from "../../lib/runtime-host-gating";

declare global {
  interface Window {
    umami?: { track: (eventName: string, eventData?: Record<string, string>) => void };
  }
}

const name = (value: string | null | undefined): string => {
  const text = value?.trim() ?? "";
  return text === "" ? "unknown" : text;
};

if (isProductionHostMatch(readExpectedSiteHostname(), window.location.hostname)) {
  document.addEventListener("click", (event) => {
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
    if (link === null || typeof window.umami?.track !== "function") return;
    const href = name(link.getAttribute("href"));
    const { navPageId, navSource, umamiTrackArticle, umamiTrackSocial, umamiTrackBook, socialPlatform } = link.dataset;
    let sent: [string, Record<string, string>] | null = null;
    if (navPageId === "work" || navPageId === "project" || navPageId === "stats") {
      sent = ["nav-click", { page: navPageId, source: navSource ?? "nav" }];
    } else if (umamiTrackArticle === "true") {
      sent = ["article-click", { href, title: name(link.textContent) }];
    } else if (umamiTrackSocial === "true") {
      sent = ["social-click", { platform: name(socialPlatform), href }];
    } else if (umamiTrackBook !== undefined) {
      const title =
        link.parentElement?.querySelector(".book-strip--title") ?? link.querySelector(".book-catalogue-title");
      sent = ["book-click", { title: name(title?.textContent ?? link.textContent), href }];
    } else if (link.closest("[data-language-switcher-menu]") !== null) {
      sent = ["language-change", { from: name(document.documentElement.lang), to: name(link.getAttribute("lang")) }];
    }
    if (sent !== null) window.umami.track(...sent);
  });
}
