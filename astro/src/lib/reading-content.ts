import {
  asRecord,
  loadSiteContentRoot,
  readLocaleInfo,
  readSiteContentFile,
  readString,
  readStringArray,
  type LocaleInfo,
  type MetaText,
  type SiteData,
} from "./content-loader-shared";
import type { z } from "astro/zod";
import { readingPageSchema } from "./content-schema.ts";
import { mapLangs, type Lang } from "./locale-config";

interface ReadingLanguage {
  readonly name: string;
  readonly lang: string;
  readonly level: string;
  readonly note: string;
}

interface ReadingNote {
  readonly title: string;
  readonly author?: string;
  readonly date?: string;
  readonly href?: string;
  readonly paragraphs: readonly string[];
}

export interface ShelfText {
  readonly title: string;
  /** Heading for undated books at the top of the shelf: the newest arrivals. */
  readonly recentLabel: string;
  /** Heading for any other book without a read date. */
  readonly undatedLabel: string;
  /** Book counts, with "{count}" standing for the number. */
  readonly countOne: string;
  readonly countOther: string;
}

interface ReadingReview {
  readonly quote: string;
  /** The book's cover file name in the Goodreads snapshot. */
  readonly book: string;
}

export interface AtlasText {
  readonly title: string;
  readonly intro?: string;
  readonly insetLabel: string;
  readonly homeLabel: string;
  readonly listTitle: string;
  readonly slideHint: string;
  readonly key: { readonly title: string; readonly bn: string; readonly en: string; readonly urAr: string };
}

/** The chart text, as reading.json spells it. */
export type ChartsText = z.output<typeof readingPageSchema>["locales"]["en"]["charts"];

export interface ReadingPageContent {
  readonly lang: Lang;
  readonly site: SiteData & { readonly locale: LocaleInfo };
  readonly route: string;
  readonly homeRoute: string;
  /** The page's route in every language, for the hreflang links. */
  readonly pageRoutes: Readonly<Record<Lang, string>>;
  readonly meta: MetaText;
  readonly title: string;
  readonly intro: readonly string[];
  readonly languages: { readonly title: string; readonly intro?: string; readonly items: readonly ReadingLanguage[] };
  readonly notes: { readonly title: string; readonly items: readonly ReadingNote[] };
  readonly shelf: ShelfText;
  readonly reviews: { readonly label: string; readonly items: readonly ReadingReview[] };
  readonly atlas: AtlasText;
  readonly charts: ChartsText;
  readonly footerHtml: string;
}

export function loadReadingPageContent(lang: Lang): ReadingPageContent {
  const root = loadSiteContentRoot();
  const site = asRecord(root.site, "root.site");
  const siteLocale = asRecord(asRecord(site["locales"], "root.site.locales")[lang], `root.site.locales.${lang}`);
  const routes = asRecord(root.routes, "root.routes");
  const indexRoutes = asRecord(routes["index"], "root.routes.index");
  const readingRoutes = asRecord(routes["reading"], "root.routes.reading");
  const pageRoutes = mapLangs((code) => readString(readingRoutes, code, "root.routes.reading"));

  const locale = readSiteContentFile("pages/reading.json", readingPageSchema).locales[lang];
  const { meta, header, languages, notes, shelf, reviews, atlas } = locale;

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
      locale: readLocaleInfo(siteLocale, `root.site.locales.${lang}`),
    },
    route: pageRoutes[lang],
    homeRoute: readString(indexRoutes, lang, "root.routes.index"),
    pageRoutes,
    meta,
    title: header.site_title,
    intro: locale.intro,
    languages,
    notes,
    shelf: {
      title: shelf.title,
      recentLabel: shelf.recent_label,
      undatedLabel: shelf.undated_label,
      countOne: shelf.count_one,
      countOther: shelf.count_other,
    },
    reviews,
    atlas: {
      title: atlas.title,
      ...(atlas.intro === undefined ? {} : { intro: atlas.intro }),
      insetLabel: atlas.inset_label,
      homeLabel: atlas.home_label,
      listTitle: atlas.list_title,
      slideHint: atlas.slide_hint,
      key: { title: atlas.key.title, bn: atlas.key.bn, en: atlas.key.en, urAr: atlas.key.ur_ar },
    },
    charts: locale.charts,
    footerHtml: locale.footer_html,
  };
}
