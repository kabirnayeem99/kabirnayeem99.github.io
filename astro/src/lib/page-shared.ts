import { versioned } from "./asset-version";
import { assetHref } from "./work-project-content";

export const UMAMI_WEBSITE_ID = "cdec8895-be63-42d6-a490-12dd2ea8f35c";

const OG_IMAGE_PATH = "assets/images/og-card.png";
const STYLESHEET_PATH = "assets/css/styles.css";
const FAVICON_32_PATH = "assets/icons/favicon-32x32.png";
const FAVICON_16_PATH = "assets/icons/favicon-16x16.png";
const FAVICON_ICO_PATH = "assets/icons/favicon.ico";
const APPLE_TOUCH_ICON_PATH = "assets/icons/apple-touch-icon.png";
const MANIFEST_PATH = "site.webmanifest";
const SERVICE_WORKER_PATH = "service-worker.js";

export const PAGE_LAYOUT = {
  skipLinkClass: "skip-link",
  siteClass: "site",
  mainContentId: "main-content",
} as const;

export function buildOgImageUrl(baseUrl: string): string {
  // versioned, so a site that keeps link previews fetches a changed card again
  return `${baseUrl}/${versioned(OG_IMAGE_PATH)}`;
}

/** Pages with a stylesheet of their own, built from src/styles/bundles/<name>.css. */
export type PageStyle = "home" | "project" | "reading" | "stats" | "work" | "blog";

export interface PageAssetHrefs {
  readonly stylesheetHref: string;
  readonly pageStylesheetHref: string | undefined;
  readonly favicon32Href: string;
  readonly favicon16Href: string;
  readonly faviconIcoHref: string;
  readonly appleTouchIconHref: string;
  readonly manifestHref: string;
  readonly swPath: string;
}

export function buildPageAssetHrefs(currentRoute: string, pageStyle?: PageStyle): PageAssetHrefs {
  return {
    // stylesheets keep their names from build to build: their content version is in the URL
    stylesheetHref: versioned(assetHref(currentRoute, STYLESHEET_PATH)),
    pageStylesheetHref:
      pageStyle === undefined ? undefined : versioned(assetHref(currentRoute, `assets/css/${pageStyle}.css`)),
    favicon32Href: assetHref(currentRoute, FAVICON_32_PATH),
    favicon16Href: assetHref(currentRoute, FAVICON_16_PATH),
    faviconIcoHref: assetHref(currentRoute, FAVICON_ICO_PATH),
    appleTouchIconHref: assetHref(currentRoute, APPLE_TOUCH_ICON_PATH),
    manifestHref: assetHref(currentRoute, MANIFEST_PATH),
    swPath: assetHref(currentRoute, SERVICE_WORKER_PATH),
  };
}
