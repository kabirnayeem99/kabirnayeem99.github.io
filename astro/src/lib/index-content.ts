import {
  asRecord,
  loadSiteContentRoot,
  readLangStringMap,
  readLocaleInfo,
  readOptionalString,
  readOptionalStringArray,
  readRouteMap,
  readString,
  readStringArray,
  type LocaleInfo,
  type MetaText,
  type SiteData,
} from "./content-loader-shared";
import { PAGE_IDS, type Lang, type PageId } from "./locale-config";
import { withLastFinished } from "./last-finished";

export type { Lang, PageId } from "./locale-config";

interface HeaderText {
  readonly siteTitle: string;
  readonly tagline: string;
}

export interface IndexAction {
  readonly label: string;
  readonly href?: string;
  readonly pageId?: PageId;
  readonly variant: "primary" | "secondary";
}

interface ContentCard {
  readonly title: string;
  readonly href?: string;
  readonly meta?: string;
  readonly paragraphs: readonly string[];
  readonly bullets: readonly string[];
}

interface ArticleLink {
  readonly title: string;
  readonly href: string;
  readonly summary: string;
}

interface IndexImage {
  readonly src: string;
  readonly alt: string;
  readonly width: number;
  readonly height: number;
  /** Short handwritten-style label under a print (e.g. "web · Edumax"). */
  readonly caption?: string;
}

/** The small drawing beside a "these days" label (content-schema.ts). */
export type NowMark = "learning" | "reading" | "building";

const isNowMark = (value: unknown): value is NowMark =>
  value === "learning" || value === "reading" || value === "building";

interface NowItem {
  readonly label: string;
  readonly mark?: NowMark;
  readonly html: string;
  readonly image?: IndexImage;
}

interface IndexSection {
  readonly title: string;
  readonly paragraphs: readonly string[];
  /** Prints taped beside the section's text (e.g. covers of the books being read). */
  readonly images: readonly IndexImage[];
  /** Ids of the projects shown with their pictures, the first one large; the others are named. */
  readonly projects: readonly string[];
  /** "These days": a short labelled list, each line with an optional picture beside it. */
  readonly items: readonly NowItem[];
  readonly highlights: readonly ContentCard[];
  readonly tags: readonly string[];
  readonly articles: readonly ArticleLink[];
  readonly actions: readonly IndexAction[];
  readonly contacts: readonly string[];
}

interface WakaTimeSection {
  readonly title: string;
  readonly statusText: string;
  readonly languagesUrl: string;
  readonly summaryUrl: string;
  readonly ariaLabel: string;
}

interface GoodreadsSection {
  readonly title: string;
  readonly statusText: string;
  readonly widgetId: string;
  readonly scriptSrc: string;
}

interface StatsCompactContent {
  readonly wakatime: WakaTimeSection;
  readonly goodreads: GoodreadsSection;
}

interface IndexSiteData extends SiteData {
  readonly locale: LocaleInfo;
  readonly languageMenuLabels: Readonly<Record<Lang, string>>;
}

interface RouteTable {
  readonly index: Readonly<Record<Lang, string>>;
  readonly work: Readonly<Record<Lang, string>>;
  readonly project: Readonly<Record<Lang, string>>;
  readonly blog: Readonly<Record<Lang, string>>;
  readonly stats: Readonly<Record<Lang, string>>;
  readonly reading: Readonly<Record<Lang, string>>;
}

interface IslandInsetText {
  readonly name: string;
  readonly latitude: string;
  readonly longitude: string;
  /** The handwritten note beside the island. */
  readonly note: string;
  /** The word written first in the tagline and crossed out (the writer he meant to be). */
  readonly struck: string;
  /** What the avatar sketch shows. */
  readonly sketchAlt: string;
}

export interface IndexPageContent {
  readonly lang: Lang;
  readonly site: IndexSiteData;
  readonly routes: RouteTable;
  readonly navigation: readonly PageId[];
  readonly navigationLabels: Readonly<Record<PageId, string>>;
  readonly meta: MetaText;
  readonly header: HeaderText;
  readonly islandInset: IslandInsetText;
  readonly summaryCard: readonly string[];
  readonly sections: readonly IndexSection[];
  readonly topActions: readonly IndexAction[];
  readonly socialRowLabel: string;
  readonly footerHtml: string;
  readonly statsCompact: StatsCompactContent;
  readonly route: string;
}

function isPageId(value: string): value is PageId {
  return PAGE_IDS.some((pageId) => pageId === value);
}

const NAV_ONLY_PAGES: ReadonlySet<string> = new Set(["reading"]);

function readNowItems(source: Record<string, unknown>, path: string): readonly NowItem[] {
  const value = source["items"];
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new Error(`Expected array at ${path}.items`);
  }
  return value.map((raw, index) => {
    const itemPath = `${path}.items[${index}]`;
    const item = asRecord(raw, itemPath);
    const image =
      item["image"] === undefined ? undefined : readIndexImages({ image: [item["image"]] }, "image", itemPath)[0];
    const mark = item["mark"];
    return {
      label: readString(item, "label", itemPath),
      ...(isNowMark(mark) ? { mark } : {}),
      html: withLastFinished(readString(item, "html", itemPath)),
      ...(image === undefined ? {} : { image }),
    };
  });
}

function readPageIdArray(source: Record<string, unknown>, key: string, path: string): readonly PageId[] {
  const entries = readStringArray(source, key, path);
  const pageIds: PageId[] = [];
  for (const [index, entry] of entries.entries()) {
    if (isPageId(entry)) {
      pageIds.push(entry);
      continue;
    }
    // Pages with their own loader (reading): in the nav, not among the shared page ids.
    if (NAV_ONLY_PAGES.has(entry)) {
      continue;
    }
    throw new Error(`Expected page id at ${path}.${key}[${index}]`);
  }
  return pageIds;
}

function readAction(source: Record<string, unknown>, path: string): IndexAction {
  const label = readString(source, "label", path);
  const href = readOptionalString(source, "href", path);
  const pageIdRaw = source["page_id"];
  const variantRaw = readString(source, "variant", path);

  const variant: "primary" | "secondary" =
    variantRaw === "primary" || variantRaw === "secondary"
      ? variantRaw
      : (() => {
          throw new Error(`Expected variant at ${path}.variant`);
        })();

  let pageId: PageId | undefined;
  if (pageIdRaw !== undefined) {
    if (typeof pageIdRaw === "string" && isPageId(pageIdRaw)) {
      pageId = pageIdRaw;
    } else {
      throw new Error(`Expected page id at ${path}.page_id`);
    }
  }

  if (href === undefined && pageId === undefined) {
    throw new Error(`Expected href or page_id at ${path}`);
  }

  const action: {
    label: string;
    variant: "primary" | "secondary";
    href?: string;
    pageId?: PageId;
  } = {
    label,
    variant,
  };
  if (href !== undefined) {
    action.href = href;
  }
  if (pageId !== undefined) {
    action.pageId = pageId;
  }

  return action;
}

function readActions(source: Record<string, unknown>, key: string, path: string): readonly IndexAction[] {
  const value = source[key];
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new Error(`Expected array at ${path}.${key}`);
  }

  const output: IndexAction[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const itemPath = `${path}.${key}[${index}]`;
    const item = asRecord(value[index], itemPath);
    output.push(readAction(item, itemPath));
  }
  return output;
}

function readContentCards(source: Record<string, unknown>, key: string, path: string): readonly ContentCard[] {
  const value = source[key];
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new Error(`Expected array at ${path}.${key}`);
  }
  const output: ContentCard[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const itemPath = `${path}.${key}[${index}]`;
    const item = asRecord(value[index], itemPath);
    const href = readOptionalString(item, "href", itemPath);
    const meta = readOptionalString(item, "meta", itemPath);
    const card: {
      title: string;
      paragraphs: readonly string[];
      bullets: readonly string[];
      href?: string;
      meta?: string;
    } = {
      title: readString(item, "title", itemPath),
      paragraphs: readOptionalStringArray(item, "paragraphs", itemPath),
      bullets: readOptionalStringArray(item, "bullets", itemPath),
    };
    if (href !== undefined) {
      card.href = href;
    }
    if (meta !== undefined) {
      card.meta = meta;
    }
    output.push(card);
  }
  return output;
}

function readArticles(source: Record<string, unknown>, key: string, path: string): readonly ArticleLink[] {
  const value = source[key];
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new Error(`Expected array at ${path}.${key}`);
  }
  const output: ArticleLink[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const itemPath = `${path}.${key}[${index}]`;
    const item = asRecord(value[index], itemPath);
    output.push({
      title: readString(item, "title", itemPath),
      href: readString(item, "href", itemPath),
      summary: readString(item, "summary", itemPath),
    });
  }
  return output;
}

function readIndexImages(source: Record<string, unknown>, key: string, path: string): readonly IndexImage[] {
  const value = source[key];
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new Error(`Expected array at ${path}.${key}`);
  }
  return value.map((raw, index) => {
    const imagePath = `${path}.${key}[${index}]`;
    const image = asRecord(raw, imagePath);
    const { width, height } = image;
    if (typeof width !== "number" || typeof height !== "number") {
      throw new Error(`Expected numeric width/height at ${imagePath}`);
    }
    const caption = readOptionalString(image, "caption", imagePath);
    return {
      src: readString(image, "src", imagePath),
      alt: readString(image, "alt", imagePath),
      width,
      height,
      ...(caption === undefined ? {} : { caption }),
    };
  });
}

function readIndexSections(source: Record<string, unknown>, path: string): readonly IndexSection[] {
  const value = source["sections"];
  if (!Array.isArray(value)) {
    throw new Error(`Expected array at ${path}.sections`);
  }

  const output: IndexSection[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const itemPath = `${path}.sections[${index}]`;
    const item = asRecord(value[index], itemPath);
    output.push({
      title: readString(item, "title", itemPath),
      paragraphs: readOptionalStringArray(item, "paragraphs", itemPath).map(withLastFinished),
      images: readIndexImages(item, "images", itemPath),
      projects: readOptionalStringArray(item, "projects", itemPath),
      items: readNowItems(item, itemPath),
      highlights: readContentCards(item, "highlights", itemPath),
      tags: readOptionalStringArray(item, "tags", itemPath),
      articles: readArticles(item, "articles", itemPath),
      actions: readActions(item, "actions", itemPath),
      contacts: readOptionalStringArray(item, "contacts", itemPath),
    });
  }
  return output;
}

export function loadIndexPageContent(lang: Lang): IndexPageContent {
  const root = loadSiteContentRoot();

  const site = asRecord(root.site, "root.site");
  const siteLocales = asRecord(site["locales"], "root.site.locales");
  const localeRaw = asRecord(siteLocales[lang], `root.site.locales.${lang}`);
  const languageMenuLabelsRaw = asRecord(site["language_menu_labels"], "root.site.language_menu_labels");

  const routesRaw = asRecord(root.routes, "root.routes");
  const routes: RouteTable = {
    index: readRouteMap(asRecord(routesRaw["index"], "root.routes.index"), "root.routes.index"),
    work: readRouteMap(asRecord(routesRaw["work"], "root.routes.work"), "root.routes.work"),
    project: readRouteMap(asRecord(routesRaw["project"], "root.routes.project"), "root.routes.project"),
    blog: readRouteMap(asRecord(routesRaw["blog"], "root.routes.blog"), "root.routes.blog"),
    stats: readRouteMap(asRecord(routesRaw["stats"], "root.routes.stats"), "root.routes.stats"),
    reading: readRouteMap(asRecord(routesRaw["reading"], "root.routes.reading"), "root.routes.reading"),
  };

  const navigationRaw = asRecord(root.navigation, "root.navigation");
  const navigationLabelsRaw = asRecord(root.navigation_labels, "root.navigation_labels");
  const pagesRaw = asRecord(root.pages, "root.pages");

  const indexPageRaw = asRecord(pagesRaw["index"], "root.pages.index");
  const indexLocalesRaw = asRecord(indexPageRaw["locales"], "root.pages.index.locales");
  const indexLocale = asRecord(indexLocalesRaw[lang], `root.pages.index.locales.${lang}`);
  const indexMeta = asRecord(indexLocale["meta"], `root.pages.index.locales.${lang}.meta`);
  const indexHeader = asRecord(indexLocale["header"], `root.pages.index.locales.${lang}.header`);
  const indexIsland = asRecord(indexLocale["island_inset"], `root.pages.index.locales.${lang}.island_inset`);

  const statsPageRaw = asRecord(pagesRaw["stats"], "root.pages.stats");
  const statsLocalesRaw = asRecord(statsPageRaw["locales"], "root.pages.stats.locales");
  const statsLocale = asRecord(statsLocalesRaw[lang] ?? statsLocalesRaw["en"], `root.pages.stats.locales.${lang}`);
  const statsSections = asRecord(statsLocale["sections"], `root.pages.stats.locales.${lang}.sections`);
  const statsWakaTime = asRecord(statsSections["wakatime"], `root.pages.stats.locales.${lang}.sections.wakatime`);
  const statsGoodreads = asRecord(statsSections["goodreads"], `root.pages.stats.locales.${lang}.sections.goodreads`);

  const navigation = readPageIdArray(navigationRaw, lang, "root.navigation");

  const navigationLabels: Record<PageId, string> = {
    index: readString(
      asRecord(navigationLabelsRaw["index"], "root.navigation_labels.index"),
      lang,
      "root.navigation_labels.index",
    ),
    work: readString(
      asRecord(navigationLabelsRaw["work"], "root.navigation_labels.work"),
      lang,
      "root.navigation_labels.work",
    ),
    project: readString(
      asRecord(navigationLabelsRaw["project"], "root.navigation_labels.project"),
      lang,
      "root.navigation_labels.project",
    ),
    blog: readString(
      asRecord(navigationLabelsRaw["blog"], "root.navigation_labels.blog"),
      lang,
      "root.navigation_labels.blog",
    ),
    stats: readString(
      asRecord(navigationLabelsRaw["stats"], "root.navigation_labels.stats"),
      lang,
      "root.navigation_labels.stats",
    ),
  };

  return {
    lang,
    site: {
      baseUrl: readString(site, "base_url", "root.site"),
      personName: readString(site, "person_name", "root.site"),
      websiteName: readString(site, "website_name", "root.site"),
      twitterSite: readString(site, "twitter_site", "root.site"),
      socialProfiles: readStringArray(site, "social_profiles", "root.site"),
      alsoOn: readStringArray(site, "also_on", "root.site"),
      googleSiteVerification: readString(site, "google_site_verification", "root.site"),
      yandexVerification: readString(site, "yandex_verification", "root.site"),
      locale: readLocaleInfo(localeRaw, `root.site.locales.${lang}`),
      languageMenuLabels: readLangStringMap(languageMenuLabelsRaw, "root.site.language_menu_labels"),
    },
    routes,
    navigation,
    navigationLabels,
    meta: {
      title: readString(indexMeta, "title", `root.pages.index.locales.${lang}.meta`),
      description: readString(indexMeta, "description", `root.pages.index.locales.${lang}.meta`),
      keywords: readString(indexMeta, "keywords", `root.pages.index.locales.${lang}.meta`),
    },
    header: {
      siteTitle: readString(indexHeader, "site_title", `root.pages.index.locales.${lang}.header`),
      tagline: readString(indexHeader, "tagline", `root.pages.index.locales.${lang}.header`),
    },
    islandInset: {
      name: readString(indexIsland, "name", `root.pages.index.locales.${lang}.island_inset`),
      latitude: readString(indexIsland, "latitude", `root.pages.index.locales.${lang}.island_inset`),
      longitude: readString(indexIsland, "longitude", `root.pages.index.locales.${lang}.island_inset`),
      note: readString(indexIsland, "note", `root.pages.index.locales.${lang}.island_inset`),
      struck: readString(indexIsland, "struck", `root.pages.index.locales.${lang}.island_inset`),
      sketchAlt: readString(indexIsland, "sketch_alt", `root.pages.index.locales.${lang}.island_inset`),
    },
    summaryCard: readStringArray(indexLocale, "summary_card", `root.pages.index.locales.${lang}`),
    sections: readIndexSections(indexLocale, `root.pages.index.locales.${lang}`),
    topActions: readActions(indexLocale, "top_actions", `root.pages.index.locales.${lang}`),
    socialRowLabel: readString(indexLocale, "social_row_label", `root.pages.index.locales.${lang}`),
    footerHtml: readString(indexLocale, "footer_html", `root.pages.index.locales.${lang}`),
    statsCompact: {
      wakatime: {
        // The home page shows a skills sticker sheet under this heading, not WakaTime charts.
        title:
          readOptionalString(statsWakaTime, "index_title", `root.pages.stats.locales.${lang}.sections.wakatime`) ??
          readString(statsWakaTime, "title", `root.pages.stats.locales.${lang}.sections.wakatime`),
        statusText: readString(statsWakaTime, "status_text", `root.pages.stats.locales.${lang}.sections.wakatime`),
        languagesUrl: readString(statsWakaTime, "languages_url", `root.pages.stats.locales.${lang}.sections.wakatime`),
        summaryUrl: readString(statsWakaTime, "summary_url", `root.pages.stats.locales.${lang}.sections.wakatime`),
        ariaLabel: readString(statsWakaTime, "aria_label", `root.pages.stats.locales.${lang}.sections.wakatime`),
      },
      goodreads: {
        // The home shelf shows hand-picked favourites, not the full read list, so it
        // can carry its own heading; otherwise it shares the stats page's.
        title:
          readOptionalString(statsGoodreads, "index_title", `root.pages.stats.locales.${lang}.sections.goodreads`) ??
          readString(statsGoodreads, "title", `root.pages.stats.locales.${lang}.sections.goodreads`),
        statusText: readString(statsGoodreads, "status_text", `root.pages.stats.locales.${lang}.sections.goodreads`),
        widgetId: readString(statsGoodreads, "widget_id", `root.pages.stats.locales.${lang}.sections.goodreads`),
        scriptSrc: readString(statsGoodreads, "script_src", `root.pages.stats.locales.${lang}.sections.goodreads`),
      },
    },
    route: routes.index[lang],
  };
}
