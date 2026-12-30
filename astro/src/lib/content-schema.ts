// The shape of every JSON file the site is built from. content-validate.ts runs these over
// the files (the build fails on any problem); the loaders use them for their types.
//
// Plain Node imports this file too (tests, astro.config.mjs, the stats refresh script), so
// relative imports carry their extension.
import { z } from "astro/zod";
import { ICON_NAMES } from "./icon-names.ts";
import { ALL_PAGE_IDS, LANGS, PAGE_IDS } from "./locale-config.ts";
import { resolveSocialPlatformFromHref } from "./social-chip-icons.ts";

/* ---------- Values ---------- */

const text = z.string().refine((value) => value.trim().length > 0, { error: "must not be empty" });

function isWebUrl(value: string): boolean {
  return /^https?:\/\/[^\s]+$/.test(value) && URL.canParse(value);
}

const webUrl = z.string().refine(isWebUrl, { error: "must be a full http(s) URL without spaces" });

/** A link the visitor follows: a web address or an email address. */
const href = z.string().refine((value) => isWebUrl(value) || /^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), {
  error: "must be a full http(s) URL or a mailto: address",
});

/** A file under public/. content-validate.ts also checks that it exists. */
const assetPath = z
  .string()
  .regex(/^assets\/[^\s?#]+\.(?:avif|gif|jpe?g|png|svg|webp)$/, { error: 'must be an image path starting "assets/"' });

const route = z
  .string()
  .regex(/^(?:[a-z0-9-]+\/)*[a-z0-9-]+\.html$/, { error: 'must be a relative page route such as "bn/work.html"' });

const dimension = z.int().positive();
const digits = z.string().regex(/^\d+$/, { error: "must be digits only" });
const languageTag = z.string().regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]+)*$/, { error: "must be a language tag" });
const icon = z.enum(ICON_NAMES, { error: (issue) => `unknown icon ${JSON.stringify(issue.input)}` });
const pageId = z.enum(PAGE_IDS);
const anyPageId = z.enum(ALL_PAGE_IDS);

/** One value in every language; a missing one is a missing translation. */
function perLang<T extends z.ZodType>(schema: T) {
  return z.strictObject({ en: schema, bn: schema, ar: schema, ur: schema });
}

/* ---------- Shared files ---------- */

const localeInfoSchema = z.strictObject({
  dir: z.enum(["ltr", "rtl"]),
  author: text,
  language_switcher_label: text,
  og_image_alt: text,
  labels: z.strictObject({
    skip_to_main: text,
    close_page: text,
    open_menu: text,
    last_updated: text,
    back_to_top: text,
    theme_dark: text,
    theme_light: text,
  }),
  build_timestamp: z.strictObject({
    prefix: text,
    day_period: z.strictObject({ morning: text, afternoon: text, evening: text }),
  }),
  social_platform_labels: z.strictObject({ github: text, linkedin: text, medium: text, leetcode: text }),
});

const socialProfile = webUrl.refine(
  (value) => {
    try {
      resolveSocialPlatformFromHref(value);
      return true;
    } catch {
      return false;
    }
  },
  { error: "must be a GitHub, LinkedIn, Medium or LeetCode address" },
);

export const siteSchema = z.strictObject({
  base_url: webUrl.refine((value) => !value.endsWith("/"), { error: "must not end with a slash" }),
  person_name: text,
  website_name: text,
  twitter_site: z.string().regex(/^@\w+$/, { error: 'must be a handle such as "@name"' }),
  social_profiles: z.array(socialProfile),
  // profiles elsewhere that the header does not link: named to search engines (sameAs) and agents
  also_on: z.array(webUrl),
  google_site_verification: text,
  yandex_verification: text,
  language_menu_labels: perLang(text),
  locales: perLang(localeInfoSchema),
});

const routeMap = perLang(route);

export const routesSchema = z.strictObject({
  index: routeMap,
  work: routeMap,
  project: routeMap,
  blog: routeMap,
  stats: routeMap,
  reading: routeMap,
});

// Each language lists every page once: every page exists in every language.
const navOrder = z.array(anyPageId).superRefine((entries, context) => {
  entries.forEach((entry, index) => {
    if (entries.indexOf(entry) !== index) {
      context.addIssue({ code: "custom", path: [index], message: `"${entry}" is listed twice` });
    }
  });
  for (const id of ALL_PAGE_IDS) {
    if (!entries.includes(id)) {
      context.addIssue({ code: "custom", message: `page "${id}" is missing` });
    }
  }
});

export const navigationSchema = perLang(navOrder);

const navLabel = perLang(text);

export const navigationLabelsSchema = z.strictObject({
  index: navLabel,
  work: navLabel,
  project: navLabel,
  blog: navLabel,
  stats: navLabel,
  reading: navLabel,
});

const skillsSchema = z.strictObject({
  groups: z.array(
    z.strictObject({
      label: perLang(text),
      items: z.array(
        z.strictObject({
          name: text,
          /** A plain word rather than a brand: written in each language. */
          names: perLang(text).optional(),
          icon: icon.optional(),
          lang: languageTag.optional(),
          note: perLang(text).optional(),
        }),
      ),
    }),
  ),
});

// A pick missing from the snapshot is skipped by the home page, so it is not an error here.
const coverName = z.string().regex(/^[^/\s]+\.webp$/, { error: "must be a .webp file name" });
const coverList = z
  .array(coverName)
  .refine((names) => new Set(names).size === names.length, { error: "lists a book twice" });
export const featuredBooksSchema = z
  .strictObject({
    /** On the home shelf on every visit; the rest of `books` take turns. */
    always: coverList,
    books: coverList,
  })
  .refine(({ always, books }) => always.every((name) => books.includes(name)), {
    error: "`always` names a book that `books` does not list",
  });

// The note shown over a home shelf cover, by cover file name. tests/unit/book-notes.test.ts
// checks that every book in featured-books.json `books` has one.
export const bookNotesSchema = z.strictObject({
  books: z.record(coverName, perLang(z.strictObject({ what: text, why: text }))),
});

// Where the reading page atlas puts each book; a book missing from the snapshot is skipped.
const mapPoint = { lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) };
export const bookPlacesSchema = z.strictObject({
  /** The "you are here" pin. */
  home: z.strictObject({ ...mapPoint, names: perLang(text) }),
  places: z
    .array(
      z.strictObject({
        id: z.string().regex(/^[a-z0-9-]+$/, { error: "must be lowercase letters, digits and hyphens" }),
        ...mapPoint,
        names: perLang(text),
        books: coverList.min(1),
        /** A journey, drawn as a line through these points in order. */
        route: z.exactOptional(z.array(z.strictObject(mapPoint)).min(2)),
      }),
    )
    .refine((places) => new Set(places.map(({ id }) => id)).size === places.length, { error: "repeats an id" }),
});

/* ---------- Generated files ---------- */

// Written by Python's datetime.isoformat() and JavaScript's toISOString(): "Z", an offset,
// or (for a date typed into the snapshot by hand and written back) no zone at all.
const timestamp = z.iso.datetime({ offset: true, local: true, error: "must be an ISO 8601 date and time" });

// scripts/goodreads_snapshot/update_goodreads_snapshot.py writes this file.
const goodreadsSnapshotSchema = z.strictObject({
  generatedAt: timestamp,
  books: z
    .array(
      z.strictObject({
        title: text,
        href: webUrl,
        alt: z.string(),
        imageUrl: webUrl,
        imageLocal: z.string().regex(/^\/assets\/.+/, { error: 'must start with "/assets/"' }),
        imageFileName: z.string().regex(/^[^/]+$/, { error: "must be a file name" }),
        dateRead: timestamp.nullable(),
      }),
    )
    // <last-finished/> in the page copy needs a book to name.
    .min(1),
});

// scripts/goodreads_snapshot/update_book_facts.py writes this file: public facts about each
// book in the snapshot, keyed by Goodreads book id, for the reading page's charts.
export const bookFactsSchema = z.strictObject({
  generatedAt: timestamp,
  books: z.record(
    z.string().regex(/^\d+$/, { error: "must be a Goodreads book id" }),
    z.strictObject({
      title: z.string(),
      author: z.string(),
      pages: z.int().positive().nullable(),
      published: z.int().max(2100).nullable(),
      language: z.string(),
      genres: z.array(z.string()),
      averageRating: z.number().min(0).max(5).nullable(),
      ratingsCount: z.int().nonnegative(),
    }),
  ),
});

// scripts/refresh-stats-snapshots.ts writes this file, and keeps a source's previous figures
// when the new ones do not match these. Objects passed through from an API are loose: the
// service may add fields at any time.
const count = z.int().nonnegative();
const calendarDate = z.iso.date({ error: "must be a date as YYYY-MM-DD" });

export const statsSnapshotSourceSchemas = {
  wakatime: z.strictObject({
    generatedAt: timestamp,
    languagePayload: z.strictObject({
      data: z.array(z.strictObject({ name: z.string(), percent: z.number(), color: z.string() })).min(1),
    }),
    summaryPayload: z.strictObject({
      data: z.strictObject({
        grand_total: z.looseObject({ total_seconds: z.number().positive() }),
        range: z.looseObject({ start: text, end: text }),
      }),
    }),
    // Hours tracked each year (all of it, and the part spent coding with AI), and the average
    // hours on each weekday, Monday first: reduced from WakaTime's daily figures.
    years: z
      .array(
        z.strictObject({ year: z.int().min(2000), hours: z.number().nonnegative(), aiHours: z.number().nonnegative() }),
      )
      .min(1),
    weekdays: z.array(z.number().nonnegative()).length(7),
    // Hours each day since tracking began, oldest first, from the day `from`: the heatmap.
    daily: z.strictObject({ from: calendarDate, hours: z.array(z.number().nonnegative()).min(1) }),
  }),
  githubCommits: z.strictObject({
    generatedAt: timestamp,
    total: z.record(z.string(), count),
    // Contributions each day since the first year with any, oldest first, from the day `from`.
    daily: z.strictObject({ from: calendarDate, counts: z.array(count).min(1) }),
  }),
  githubProfile: z.strictObject({
    generatedAt: timestamp,
    repos: z
      .array(
        z.strictObject({
          name: z.string(),
          description: z.string(),
          stars: count,
          language: z.string().nullable(),
          htmlUrl: webUrl,
        }),
      )
      .min(1),
    mergedPrs: count,
    issuesOpened: count,
    languages: z.record(z.string(), count),
  }),
};

const statsSnapshotsSchema = z.strictObject(statsSnapshotSourceSchemas);

/* ---------- Pages ---------- */

const meta = z.strictObject({ title: text, description: text, keywords: text });
const header = z.strictObject({ site_title: text, tagline: text });
const ogType = z.enum(["website", "article"]);

const image = z.strictObject({
  src: assetPath,
  alt: text,
  width: dimension,
  height: dimension,
  caption: text.optional(),
  place: z.boolean().optional(),
});

const action = z
  .strictObject({
    label: text,
    href: href.optional(),
    page_id: pageId.optional(),
    variant: z.enum(["primary", "secondary"]),
  })
  .refine((value) => value.href !== undefined || value.page_id !== undefined, {
    error: 'needs "href" or "page_id"',
  });

const article = z.strictObject({ title: text, href, summary: text });

const video = z.strictObject({
  src: z.string().regex(/^assets\/[^\s?#]+\.mp4$/, { error: 'must be an .mp4 path starting "assets/"' }),
  poster: assetPath,
  label: text,
  width: dimension,
  height: dimension,
});

const projectId = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { error: "must be a lower-case name such as al-khair" });

const card = z.strictObject({
  /** Projects: the card's anchor, and how a job on the work page names it. */
  id: projectId.optional(),
  /** Projects: its brand's colour, behind its pictures. */
  tint: z
    .string()
    .regex(/^#[0-9a-f]{6}$/, { error: "must be a colour such as #1d4ed8" })
    .optional(),
  /** Work: the projects (by id) shown together under the job. */
  projects: z.array(projectId).optional(),
  title: text,
  href: href.optional(),
  meta: text.optional(),
  paragraphs: z.array(text).optional(),
  bullets: z.array(text).optional(),
  images: z.array(image).optional(),
  videos: z.array(video).optional(),
  logo: image.optional(),
  stickers: z.array(z.strictObject({ icon, label: text })).optional(),
  tags: z.array(text).optional(),
  snippet: text.optional(),
});

const indexSection = z.strictObject({
  title: text,
  paragraphs: z.array(text).optional(),
  images: z.array(image).optional(),
  // ids of the projects shown with their pictures, the first one large; the others are named
  projects: z.array(text).optional(),
  // mark: which small drawing sits beside the item's label, for reading the list at a glance
  items: z
    .array(
      z.strictObject({
        label: text,
        mark: z.enum(["learning", "reading", "building"]).optional(),
        html: text,
        image: image.optional(),
      }),
    )
    .optional(),
  highlights: z.array(card.pick({ title: true, href: true, meta: true, paragraphs: true, bullets: true })).optional(),
  tags: z.array(text).optional(),
  articles: z.array(article).optional(),
  actions: z.array(action).optional(),
  contacts: z.array(text).optional(),
});

const indexLocale = z.strictObject({
  meta,
  header,
  island_inset: z.strictObject({
    name: text,
    latitude: text,
    longitude: text,
    note: text,
    struck: text,
    sketch_alt: text,
  }),
  summary_card: z.array(text),
  sections: z.array(indexSection),
  footer_html: text,
  top_actions_title: text,
  top_actions: z.array(action),
  social_row_label: text,
});

const indexPageSchema = z.strictObject({
  og_type: ogType,
  locales: perLang(indexLocale),
});

const workPageSchema = z.strictObject({
  og_type: ogType,
  locales: perLang(
    z.strictObject({
      meta,
      header,
      section_title: text,
      entries: z.array(card),
      footer_html: text,
      credits_title: text,
      tags_label: text,
      projects_link: text,
    }),
  ),
  picture_credits: z
    .array(z.strictObject({ name: text, author: text, license: text, license_url: webUrl, source: webUrl }))
    .optional(),
});

const projectPageSchema = z.strictObject({
  og_type: ogType,
  locales: perLang(
    z.strictObject({
      meta,
      header,
      /** The search box and filter chips; count holds {shown} and {total}. */
      filters: z.strictObject({
        search: text,
        kind: text,
        tech: text,
        all: text,
        count: text.regex(/^(?=.*\{shown\})(?=.*\{total\})/, { error: "needs {shown} and {total}" }),
        none: text,
        clear: text,
      }),
      /** The heading over the tool stickers (skills.json). */
      tools_title: text,
      groups: z.array(
        z.strictObject({ id: z.enum(["apps", "libraries", "websites"]), title: text, items: z.array(card) }),
      ),
      footer_html: text,
    }),
  ),
});

const blogPageSchema = z.strictObject({
  og_type: ogType,
  locales: perLang(
    z.strictObject({
      meta,
      header,
      articles: z.array(z.strictObject({ title: text, href, meta: text, date: z.iso.date(), summary: text, image })),
      footer_html: text,
    }),
  ),
});

const statsSections = z.strictObject({
  wakatime: z.strictObject({
    title: text,
    index_title: text.optional(),
    status_text: text,
    languages_url: webUrl,
    summary_url: webUrl,
    activity_url: webUrl,
    ai_hours_url: webUrl,
    weekdays_url: webUrl,
    heatmap_url: webUrl,
    aria_label: text,
    years_title: text,
    hours_key: text,
    contributions_key: text,
    since_label: text.refine((value) => value.includes("{year}"), { error: "must contain {year}" }),
    ai_share_label: text.refine((value) => value.includes("{year}"), { error: "must contain {year}" }),
    ai_label: text,
    week_title: text,
    busiest_label: text,
    workday_label: text,
    weekend_chip: text,
    weekend_label: text,
    hours_unit: text.refine((value) => value.includes("{hours}"), { error: "must contain {hours}" }),
  }),
  languages: z.strictObject({
    title: text,
    intro: text,
    wakatime_copy: text,
    wakatime_profile_href: webUrl,
    wakatime_badge_src: webUrl,
    wakatime_badge_alt: text,
    wakatime_embed_src: webUrl,
    wakatime_embed_alt: text,
    github_copy: text,
    github_profile_href: webUrl,
    github_embed_src: webUrl,
    github_embed_alt: text,
  }),
  github_commits: z.strictObject({
    title: text,
    status_text: text,
    contrib_url: webUrl,
    source_label: text,
    source_href: webUrl,
    source_text: text,
    heatmap_aria_label: text,
    legend_aria_label: text,
  }),
  learning_path: z.strictObject({ title: text, copy: text, href: webUrl, image_src: webUrl, image_alt: text }),
  reading_stats: z.strictObject({
    title: text,
    // the page's opening sentence, one clause each: {count} is set large, {year} at reading size
    headline_total: text.refine((value) => value.includes("{count}"), { error: 'must contain "{count}"' }),
    headline_bangla: text.refine((value) => value.includes("{count}"), { error: 'must contain "{count}"' }),
    headline_year: text.refine((value) => value.includes("{count}") && value.includes("{year}"), {
      error: 'must contain "{count}" and "{year}"',
    }),
    bangla_label: text,
    english_label: text,
    other_label: text,
    chart_aria_label: text,
  }),
  goodreads: z.strictObject({
    title: text,
    index_title: text.optional(),
    widget_id: digits,
    user_id: digits,
    user_name: text,
    profile_href: webUrl,
    profile_label: text,
    script_src: webUrl,
    status_text: text,
  }),
  github_profile: z.strictObject({
    title: text,
    status_text: text,
    repos_api_url: webUrl,
    prs_api_url: webUrl,
    issues_api_url: webUrl,
    source_href: webUrl,
    source_text: text,
    repos_aria_label: text,
  }),
});

const statsPageSchema = z.strictObject({
  og_type: ogType,
  locales: perLang(
    z.strictObject({
      meta,
      header,
      intro: z.array(text),
      sections: statsSections,
      /** The words the widgets' scripts write in (stats-labels.ts); hours and minutes replace
       * WakaTime's "hrs" and "mins". */
      widget_labels: z.strictObject({
        total_coded: text,
        daily_average: text,
        tracking_range: text,
        all_time_contributions: text,
        year_contributions: text.refine((value) => value.includes("{year}"), { error: 'must contain "{year}"' }),
        last_30_days: text,
        most_active_day: text,
        less: text,
        more: text,
        merged_prs: text,
        issues_opened: text,
        hours: text,
        minutes: text,
        repo: text,
        repos: text,
        coding_share: text.refine((value) => value.includes("{percent}"), { error: 'must contain "{percent}"' }),
        most_used: text,
        time_key: text,
        repos_key: text,
        contributions_row: text,
        past_year: text,
      }),
      footer_html: text,
    }),
  ),
});

// exactOptional: the reading loader hands these objects to the page as they are.
const optionalText = z.exactOptional(text);
const countText = text.refine((value) => value.includes("{count}"), { error: 'must contain "{count}"' });

// The same page in every language.
export const readingPageSchema = z.strictObject({
  og_type: ogType,
  locales: perLang(
    z.strictObject({
      meta,
      header: z.strictObject({ site_title: text }),
      intro: z.array(text),
      languages: z.strictObject({
        title: text,
        intro: optionalText,
        items: z.array(z.strictObject({ name: text, lang: languageTag, level: text, note: text })),
      }),
      notes: z.strictObject({
        title: text,
        items: z.array(
          z.strictObject({
            title: text,
            author: optionalText,
            date: z.exactOptional(calendarDate),
            href: z.exactOptional(href),
            paragraphs: z.array(text).min(1),
          }),
        ),
      }),
      shelf: z.strictObject({
        title: text,
        recent_label: text,
        undated_label: text,
        count_one: countText,
        count_other: countText,
      }),
      /** Lines from reviews, one shown per visit (the first without scripts). */
      reviews: z.strictObject({
        label: text,
        items: z
          .array(
            z.strictObject({
              quote: text,
              book: z.string().regex(/^[^/\s]+\.webp$/, { error: "must be a .webp file name" }),
            }),
          )
          .min(1),
      }),
      /** The map of where books take place; the places are in book-places.json. */
      atlas: z.strictObject({
        title: text,
        intro: optionalText,
        inset_label: text,
        home_label: text,
        list_title: text,
        /** Phones only: the map is wider than the screen and slides sideways. */
        slide_hint: text,
        key: z.strictObject({ title: text, bn: text, en: text, ur_ar: text }),
      }),
      /** Charts of the whole shelf, from book-facts.json; "{count}" stands for a number. */
      charts: z.strictObject({
        title: text,
        intro: optionalText,
        pages_title: text,
        pages_longest: text,
        /** Phones only: the wide charts slide sideways (the years open on the latest). */
        slide_hint: text,
        lengths_title: text,
        lengths_median: countText,
        genres_title: text,
        /** The radar's genre shelves (reading-charts.ts SHELVES). */
        genres: z.strictObject({
          thrillers: text,
          classics: text,
          literary: text,
          horror: text,
          history: text,
          speculative: text,
          humour: text,
          ideas: text,
        }),
        /** After a shelf's count: "books". */
        genres_unit: text,
        written_title: text,
        /** The axis label for the column of books written before 1850. */
        written_earlier: text,
        /** A decade's label: "{year}" stands for its first year ("1990s"). */
        written_decade: text.refine((value) => value.includes("{year}"), { error: 'must contain "{year}"' }),
        ratings_title: text,
        /** Under the gauge's needle: the average of every book's Goodreads average. */
        ratings_average: text,
        authors_title: text,
        languages_title: text,
        language_names: z.record(z.string(), text),
        /** Authors' names in this language, keyed by book-facts.json's spelling; English needs none. */
        author_names: z.record(z.string(), text),
        language_other: text,
        pages_count: countText,
        source: text,
      }),
      footer_html: text,
    }),
  ),
});

export const pageSchemas = {
  index: indexPageSchema,
  work: workPageSchema,
  project: projectPageSchema,
  blog: blogPageSchema,
  stats: statsPageSchema,
  reading: readingPageSchema,
} as const;

/** Every JSON file the build reads, by path under src/data. */
export const CONTENT_SCHEMAS: Readonly<Record<string, z.ZodType>> = {
  "site-content/site.json": siteSchema,
  "site-content/routes.json": routesSchema,
  "site-content/navigation.json": navigationSchema,
  "site-content/navigation-labels.json": navigationLabelsSchema,
  "site-content/skills.json": skillsSchema,
  "site-content/featured-books.json": featuredBooksSchema,
  "site-content/book-notes.json": bookNotesSchema,
  "site-content/book-places.json": bookPlacesSchema,
  "site-content/goodreads-snapshot.json": goodreadsSnapshotSchema,
  ...Object.fromEntries(ALL_PAGE_IDS.map((id) => [`site-content/pages/${id}.json`, pageSchemas[id]])),
  "stats-snapshots.json": statsSnapshotsSchema,
  "book-facts.json": bookFactsSchema,
};

/** The language a JSON path belongs to: its first segment that names one. */
export function langOfPath(path: readonly PropertyKey[]): string | undefined {
  return LANGS.find((lang) => path.includes(lang));
}
