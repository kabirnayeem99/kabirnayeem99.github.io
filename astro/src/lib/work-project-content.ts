import { toIconName, type IconName } from "./icons";
import { posix as pathPosix } from "node:path";
import {
  asRecord,
  loadSiteContentRoot,
  readLocaleInfo,
  readOptionalString,
  readOptionalStringArray,
  readRouteMap,
  readString,
  readStringArray,
  type LocaleInfo,
  type MetaText,
  type RouteMap,
  type SiteData,
} from "./content-loader-shared";
import { LANGS, OG_LOCALE_BY_LANG, type Lang } from "./locale-config";
import { newestFirst } from "./project-order";

export type { Lang } from "./locale-config";
export { OG_LOCALE_BY_LANG } from "./locale-config";

interface HeaderText {
  readonly siteTitle: string;
}

interface WorkProjectSiteData extends SiteData {
  readonly locale: LocaleInfo;
}

interface CardImage {
  readonly src: string;
  readonly alt: string;
  readonly width: number;
  readonly height: number;
  readonly caption?: string;
  /** Work page: a photo of where the work happened, shown small beside the product shots. */
  readonly place?: boolean;
}

export interface CardVideo {
  readonly src: string;
  readonly poster: string;
  readonly label: string;
  readonly width: number;
  readonly height: number;
}

interface CardSticker {
  readonly icon: IconName;
  readonly label: string;
}

export interface ContentCard {
  /** Projects: the card's anchor, and how a job on the work page names it. */
  readonly id?: string;
  /** Projects: its brand's colour, behind its pictures. */
  readonly tint?: string;
  /** Work: the projects (by id) shown together under the job. */
  readonly projects?: readonly string[];
  readonly title: string;
  readonly href?: string;
  readonly meta?: string;
  readonly paragraphs: readonly string[];
  readonly bullets: readonly string[];
  readonly images?: readonly CardImage[];
  /** Silent screen recordings, played on request. */
  readonly videos?: readonly CardVideo[];
  /** Work page only: company mark stamped beside the title. */
  readonly logo?: CardImage;
  /** Work page only: small tool/platform marks stuck on the photo stack. */
  readonly stickers?: readonly CardSticker[];
  /** Work page: handwritten name tags (client products and the like). Projects: the tech it is filtered by. */
  readonly tags?: readonly string[];
  /** A few lines of code or terminal output, shown as a taped slip in place of a photo. */
  readonly snippet?: string;
}

export interface PictureCredit {
  readonly name: string;
  readonly author: string;
  readonly license: string;
  readonly licenseUrl: string;
  readonly source: string;
}

function readCardImage(raw: unknown, imagePath: string): CardImage {
  const image = asRecord(raw, imagePath);
  const { width, height } = image;
  if (typeof width !== "number" || typeof height !== "number") {
    throw new Error(`Expected numeric width/height at ${imagePath}`);
  }
  const caption = readOptionalString(image, "caption", imagePath);
  if (image["place"] !== undefined && typeof image["place"] !== "boolean") {
    throw new Error(`Expected boolean at ${imagePath}.place`);
  }
  return {
    src: readString(image, "src", imagePath),
    alt: readString(image, "alt", imagePath),
    width,
    height,
    ...(caption === undefined ? {} : { caption }),
    ...(image["place"] === true ? { place: true } : {}),
  };
}

function readCardImages(source: Record<string, unknown>, key: string, path: string): readonly CardImage[] {
  const value = source[key];
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new Error(`Expected array at ${path}.${key}`);
  }
  return value.map((raw, index) => readCardImage(raw, `${path}.${key}[${index}]`));
}

function readCardVideos(source: Record<string, unknown>, path: string): readonly CardVideo[] {
  const value = source["videos"];
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new Error(`Expected array at ${path}.videos`);
  }
  return value.map((raw, index) => {
    const videoPath = `${path}.videos[${index}]`;
    const video = asRecord(raw, videoPath);
    const { width, height } = video;
    if (typeof width !== "number" || typeof height !== "number") {
      throw new Error(`Expected numeric width/height at ${videoPath}`);
    }
    return {
      src: readString(video, "src", videoPath),
      poster: readString(video, "poster", videoPath),
      label: readString(video, "label", videoPath),
      width,
      height,
    };
  });
}

function readCardStickers(source: Record<string, unknown>, path: string): readonly CardSticker[] {
  const value = source["stickers"];
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new Error(`Expected array at ${path}.stickers`);
  }
  return value.map((raw, index) => {
    const stickerPath = `${path}.stickers[${index}]`;
    const sticker = asRecord(raw, stickerPath);
    return {
      icon: toIconName(readString(sticker, "icon", stickerPath), `${stickerPath}.icon`),
      label: readString(sticker, "label", stickerPath),
    };
  });
}

function readPictureCredits(source: Record<string, unknown>, path: string): readonly PictureCredit[] {
  const value = source["picture_credits"];
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new Error(`Expected array at ${path}.picture_credits`);
  }
  return value.map((raw, index) => {
    const creditPath = `${path}.picture_credits[${index}]`;
    const credit = asRecord(raw, creditPath);
    return {
      name: readString(credit, "name", creditPath),
      author: readString(credit, "author", creditPath),
      license: readString(credit, "license", creditPath),
      licenseUrl: readString(credit, "license_url", creditPath),
      source: readString(credit, "source", creditPath),
    };
  });
}

export interface ProjectGroup {
  readonly title: string;
  /** The same in every language: used in the page's address when filtered. */
  readonly id: string;
  readonly items: readonly ContentCard[];
}

interface AlternateLink {
  readonly hrefLang: Lang | "x-default";
  readonly href: string;
}

interface CommonPageContent {
  readonly lang: Lang;
  readonly site: WorkProjectSiteData;
  readonly route: string;
  readonly homeRoute: string;
  readonly pageRoutes: RouteMap;
  readonly meta: MetaText;
  readonly header: HeaderText;
  readonly footerHtml: string;
}

export interface WorkPageContent extends CommonPageContent {
  readonly sectionTitle: string;
  readonly entries: readonly ContentCard[];
  readonly tagsLabel: string;
  readonly projectsLink: { readonly href: string; readonly label: string };
  readonly creditsTitle: string;
  readonly pictureCredits: readonly PictureCredit[];
}

export interface ProjectFilterLabels {
  readonly search: string;
  readonly kind: string;
  readonly tech: string;
  readonly all: string;
  /** Holds {shown} and {total}. */
  readonly count: string;
  readonly none: string;
  readonly clear: string;
}

export interface ProjectPageContent extends CommonPageContent {
  readonly groups: readonly ProjectGroup[];
  readonly filters: ProjectFilterLabels;
  /** The heading over the tool stickers. */
  readonly toolsTitle: string;
}

function readContentCards(source: Record<string, unknown>, key: string, path: string): readonly ContentCard[] {
  const value = source[key];
  if (!Array.isArray(value)) {
    throw new Error(`Expected array at ${path}.${key}`);
  }

  const cards: ContentCard[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const itemPath = `${path}.${key}[${index}]`;
    const item = asRecord(value[index], itemPath);
    const href = readOptionalString(item, "href", itemPath);
    const meta = readOptionalString(item, "meta", itemPath);
    const card: {
      title: string;
      paragraphs: readonly string[];
      bullets: readonly string[];
      id?: string;
      tint?: string;
      projects?: readonly string[];
      href?: string;
      meta?: string;
      images?: readonly CardImage[];
      videos?: readonly CardVideo[];
      logo?: CardImage;
      stickers?: readonly CardSticker[];
      tags?: readonly string[];
      snippet?: string;
    } = {
      title: readString(item, "title", itemPath),
      paragraphs: readOptionalStringArray(item, "paragraphs", itemPath),
      bullets: readOptionalStringArray(item, "bullets", itemPath),
    };

    const id = readOptionalString(item, "id", itemPath);
    if (id !== undefined) {
      card.id = id;
    }
    const tint = readOptionalString(item, "tint", itemPath);
    if (tint !== undefined) {
      card.tint = tint;
    }
    const projects = readOptionalStringArray(item, "projects", itemPath);
    if (projects.length > 0) {
      card.projects = projects;
    }
    if (href !== undefined) {
      card.href = href;
    }
    if (meta !== undefined) {
      card.meta = meta;
    }
    const images = readCardImages(item, "images", itemPath);
    if (images.length > 0) {
      card.images = images;
    }
    const videos = readCardVideos(item, itemPath);
    if (videos.length > 0) {
      card.videos = videos;
    }
    if (item["logo"] !== undefined) {
      card.logo = readCardImage(item["logo"], `${itemPath}.logo`);
    }
    const stickers = readCardStickers(item, itemPath);
    if (stickers.length > 0) {
      card.stickers = stickers;
    }
    const tags = readOptionalStringArray(item, "tags", itemPath);
    if (tags.length > 0) {
      card.tags = tags;
    }
    const snippet = readOptionalString(item, "snippet", itemPath);
    if (snippet !== undefined) {
      card.snippet = snippet;
    }

    cards.push(card);
  }

  return cards;
}

function readProjectGroups(source: Record<string, unknown>, path: string): readonly ProjectGroup[] {
  const groupsRaw = source["groups"];
  if (!Array.isArray(groupsRaw)) {
    throw new Error(`Expected array at ${path}.groups`);
  }

  const groups: ProjectGroup[] = [];
  for (let index = 0; index < groupsRaw.length; index += 1) {
    const groupPath = `${path}.groups[${index}]`;
    const group = asRecord(groupsRaw[index], groupPath);
    groups.push({
      id: readString(group, "id", groupPath),
      title: readString(group, "title", groupPath),
      items: newestFirst(readContentCards(group, "items", groupPath)),
    });
  }

  return groups;
}

interface SharedContentContext {
  readonly root: ReturnType<typeof loadSiteContentRoot>;
  readonly site: WorkProjectSiteData;
  readonly routes: Record<string, unknown>;
}

function loadSharedContext(lang: Lang): SharedContentContext {
  const root = loadSiteContentRoot();

  const site = asRecord(root.site, "root.site");
  const siteLocales = asRecord(site["locales"], "root.site.locales");
  const siteLocale = asRecord(siteLocales[lang], `root.site.locales.${lang}`);
  const routes = asRecord(root.routes, "root.routes");

  return {
    root,
    site: {
      baseUrl: readString(site, "base_url", "root.site"),
      personName: readString(site, "person_name", "root.site"),
      websiteName: readString(site, "website_name", "root.site"),
      twitterSite: readString(site, "twitter_site", "root.site"),
      socialProfiles: readStringArray(site, "social_profiles", "root.site"),
      alsoOn: readStringArray(site, "also_on", "root.site"),
      googleSiteVerification: readString(site, "google_site_verification", "root.site"),
      yandexVerification: readString(site, "yandex_verification", "root.site"),
      locale: readLocaleInfo(siteLocale, `root.site.locales.${lang}`),
    },
    routes,
  };
}

function readCommonPageContent(
  lang: Lang,
  pageId: "work" | "project",
): {
  readonly context: SharedContentContext;
  readonly localePage: Record<string, unknown>;
  readonly common: CommonPageContent;
} {
  const context = loadSharedContext(lang);
  const pages = asRecord(context.root.pages, "root.pages");
  const page = asRecord(pages[pageId], `root.pages.${pageId}`);
  const locales = asRecord(page["locales"], `root.pages.${pageId}.locales`);
  const localePage = asRecord(locales[lang], `root.pages.${pageId}.locales.${lang}`);
  const meta = asRecord(localePage["meta"], `root.pages.${pageId}.locales.${lang}.meta`);
  const header = asRecord(localePage["header"], `root.pages.${pageId}.locales.${lang}.header`);

  const workOrProjectRoutes = readRouteMap(
    asRecord(context.routes[pageId], `root.routes.${pageId}`),
    `root.routes.${pageId}`,
  );
  const indexRoutes = readRouteMap(asRecord(context.routes["index"], "root.routes.index"), "root.routes.index");

  return {
    context,
    localePage,
    common: {
      lang,
      site: context.site,
      route: workOrProjectRoutes[lang],
      homeRoute: indexRoutes[lang],
      pageRoutes: workOrProjectRoutes,
      meta: {
        title: readString(meta, "title", `root.pages.${pageId}.locales.${lang}.meta`),
        description: readString(meta, "description", `root.pages.${pageId}.locales.${lang}.meta`),
        keywords: readString(meta, "keywords", `root.pages.${pageId}.locales.${lang}.meta`),
      },
      header: {
        siteTitle: readString(header, "site_title", `root.pages.${pageId}.locales.${lang}.header`),
      },
      footerHtml: readString(localePage, "footer_html", `root.pages.${pageId}.locales.${lang}`),
    },
  };
}

export function loadWorkPageContent(lang: Lang): WorkPageContent {
  const { context, localePage, common } = readCommonPageContent(lang, "work");
  const path = `root.pages.work.locales.${lang}`;
  const page = asRecord(asRecord(context.root.pages, "root.pages")["work"], "root.pages.work");
  return {
    ...common,
    sectionTitle: readString(localePage, "section_title", path),
    entries: readContentCards(localePage, "entries", path),
    tagsLabel: readString(localePage, "tags_label", path),
    projectsLink: {
      href: routeHref(
        common.route,
        readRouteMap(asRecord(context.routes["project"], "root.routes.project"), "root.routes.project")[lang],
      ),
      label: readString(localePage, "projects_link", path),
    },
    creditsTitle: readString(localePage, "credits_title", path),
    pictureCredits: readPictureCredits(page, "root.pages.work"),
  };
}

export function loadProjectPageContent(lang: Lang): ProjectPageContent {
  const { localePage, common } = readCommonPageContent(lang, "project");
  const filtersPath = `root.pages.project.locales.${lang}.filters`;
  const filters = asRecord(localePage["filters"], filtersPath);
  return {
    ...common,
    groups: readProjectGroups(localePage, `root.pages.project.locales.${lang}`),
    filters: {
      search: readString(filters, "search", filtersPath),
      kind: readString(filters, "kind", filtersPath),
      tech: readString(filters, "tech", filtersPath),
      all: readString(filters, "all", filtersPath),
      count: readString(filters, "count", filtersPath),
      none: readString(filters, "none", filtersPath),
      clear: readString(filters, "clear", filtersPath),
    },
    toolsTitle: readString(localePage, "tools_title", `root.pages.project.locales.${lang}`),
  };
}

export function buildAlternateLinks(baseUrl: string, pageRoutes: RouteMap): readonly AlternateLink[] {
  const links: AlternateLink[] = LANGS.map((lang) => ({
    hrefLang: lang,
    href: `${baseUrl}/${pageRoutes[lang]}`,
  }));
  links.push({
    hrefLang: "x-default",
    href: `${baseUrl}/${pageRoutes.en}`,
  });
  return links;
}

export function buildOgLocaleAlternates(lang: Lang): readonly string[] {
  return LANGS.filter((entry) => entry !== lang).map((entry) => OG_LOCALE_BY_LANG[entry]);
}

// Root-absolute, so a page renders the same whichever URL form opens it (/ar.html,
// /ar/, /ar/index.html): relative paths resolve one folder too deep on the last two and
// the stylesheet, images and links all 404. The site is served from the domain root
// (GitHub Pages user site), so "/" is always the site root. The `from` route is kept for
// call-site compatibility.
function rootHref(target: string): string {
  return `/${pathPosix.normalize(target).replace(/^(\.\/|\/)+/, "")}`;
}

// The home page is linked as the site root: "/" rather than "/index.html" (which still works).
export function routeHref(_fromRoute: string, toRoute: string): string {
  return rootHref(toRoute).replace(/^\/index\.html(?=$|[#?])/, "/");
}

export function assetHref(_currentRoute: string, assetPath: string): string {
  return rootHref(assetPath);
}
