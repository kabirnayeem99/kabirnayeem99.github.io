import {
  asRecord,
  loadSiteContentRoot,
  readLocaleInfo,
  readRouteMap,
  readString,
  readStringArray,
  type LocaleInfo,
  type MetaText,
  type RouteMap,
  type SiteData,
} from "./content-loader-shared";
import type { Lang } from "./site-types";

interface HeaderText {
  readonly siteTitle: string;
}

interface WakaTimeSection {
  readonly title: string;
  readonly statusText: string;
  readonly languagesUrl: string;
  readonly summaryUrl: string;
  readonly ariaLabel: string;
  readonly yearsTitle: string;
  readonly aiLabel: string;
  readonly weekTitle: string;
  readonly hoursUnit: string;
  readonly hoursKey: string;
  readonly contributionsKey: string;
  readonly sinceLabel: string;
  readonly aiShareLabel: string;
  readonly busiestLabel: string;
  readonly workdayLabel: string;
  readonly weekendChip: string;
  readonly weekendLabel: string;
}

interface GitHubCommitsSection {
  readonly title: string;
  readonly statusText: string;
  readonly contribUrl: string;
  readonly sourceLabel: string;
  readonly sourceHref: string;
  readonly sourceText: string;
  readonly heatmapAriaLabel: string;
  readonly legendAriaLabel: string;
}

interface LeetCodeSection {
  readonly title: string;
  readonly copy: string;
  readonly username: string;
  readonly apiUrl: string;
  readonly profileHref: string;
  readonly profileLabel: string;
  readonly statusText: string;
}

interface LearningPathSection {
  readonly title: string;
  readonly copy: string;
  readonly href: string;
  readonly imageSrc: string;
  readonly imageAlt: string;
}

interface GoodreadsSection {
  readonly title: string;
  readonly statusText: string;
  readonly widgetId: string;
  readonly userId: string;
  readonly userName: string;
  readonly profileHref: string;
  readonly profileLabel: string;
  readonly scriptSrc: string;
}

interface ReadingStatsSection {
  readonly title: string;
  /** The opening sentence, one clause each; {count} and {year} are filled in by the page. */
  readonly headlineTotal: string;
  readonly headlineBangla: string;
  readonly headlineYear: string;
  readonly banglaLabel: string;
  readonly englishLabel: string;
  readonly otherLabel: string;
  readonly chartAriaLabel: string;
}

interface GitHubProfileSection {
  readonly title: string;
  readonly statusText: string;
  readonly reposApiUrl: string;
  readonly prsApiUrl: string;
  readonly issuesApiUrl: string;
  readonly sourceHref: string;
  readonly sourceText: string;
  readonly reposAriaLabel: string;
}

interface StatsSections {
  readonly wakatime: WakaTimeSection;
  readonly githubCommits: GitHubCommitsSection;
  readonly githubProfile: GitHubProfileSection;
  readonly leetcode: LeetCodeSection;
  readonly learningPath: LearningPathSection;
  readonly goodreads: GoodreadsSection;
  readonly readingStats: ReadingStatsSection;
}

interface StatsSiteData extends SiteData {
  readonly locale: LocaleInfo;
}

interface StatsTyping {
  readonly title: string;
  readonly trackedOn: string;
  readonly siteName: string;
  readonly summary: string;
  readonly recorded: string;
  readonly personalBest: string;
  readonly recentAverage: string;
  readonly allTimeAverage: string;
  readonly accuracy: string;
  readonly wpm: string;
}

export interface StatsPageContent {
  readonly lang: Lang;
  readonly site: StatsSiteData;
  readonly meta: MetaText;
  readonly header: HeaderText;
  readonly intro: readonly string[];
  readonly sections: StatsSections;
  readonly typing: StatsTyping;
  /** For the widgets' scripts, by the keys of widget_labels in pages/stats.json. */
  readonly widgetLabels: Readonly<Record<string, string>>;
  readonly footerHtml: string;
  readonly homeRoute: string;
  readonly route: string;
  readonly pageRoutes: RouteMap;
}

export function loadStatsPageContent(lang: Lang): StatsPageContent {
  const root = loadSiteContentRoot();

  const site = asRecord(root.site, "root.site");
  const siteLocales = asRecord(site["locales"], "root.site.locales");
  const localeRaw = asRecord(siteLocales[lang], `root.site.locales.${lang}`);

  const routes = asRecord(root.routes, "root.routes");
  const routeIndex = readRouteMap(asRecord(routes["index"], "root.routes.index"), "root.routes.index");
  const routeStats = readRouteMap(asRecord(routes["stats"], "root.routes.stats"), "root.routes.stats");

  const pages = asRecord(root.pages, "root.pages");
  const statsPage = asRecord(pages["stats"], "root.pages.stats");
  const statsLocales = asRecord(statsPage["locales"], "root.pages.stats.locales");
  const statsLocale = asRecord(statsLocales[lang] ?? statsLocales["en"], `root.pages.stats.locales.${lang}`);
  const meta = asRecord(statsLocale["meta"], `root.pages.stats.locales.${lang}.meta`);
  const header = asRecord(statsLocale["header"], `root.pages.stats.locales.${lang}.header`);
  const sections = asRecord(statsLocale["sections"], `root.pages.stats.locales.${lang}.sections`);
  const typingPath = `root.pages.stats.locales.${lang}.typing`;
  const typing = asRecord(statsLocale["typing"], typingPath);
  const labelsPath = `root.pages.stats.locales.${lang}.widget_labels`;
  const widgetLabels = asRecord(statsLocale["widget_labels"], labelsPath);
  const wakatime = asRecord(sections["wakatime"], `root.pages.stats.locales.${lang}.sections.wakatime`);
  const githubCommits = asRecord(
    sections["github_commits"],
    `root.pages.stats.locales.${lang}.sections.github_commits`,
  );
  const leetcode = asRecord(sections["leetcode"], `root.pages.stats.locales.${lang}.sections.leetcode`);
  const learningPath = asRecord(sections["learning_path"], `root.pages.stats.locales.${lang}.sections.learning_path`);
  const goodreads = asRecord(sections["goodreads"], `root.pages.stats.locales.${lang}.sections.goodreads`);
  const readingStatsPath = `root.pages.stats.locales.${lang}.sections.reading_stats`;
  const readingStats = asRecord(sections["reading_stats"], readingStatsPath);
  const githubProfile = asRecord(
    sections["github_profile"],
    `root.pages.stats.locales.${lang}.sections.github_profile`,
  );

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
    },
    meta: {
      title: readString(meta, "title", `root.pages.stats.locales.${lang}.meta`),
      description: readString(meta, "description", `root.pages.stats.locales.${lang}.meta`),
      keywords: readString(meta, "keywords", `root.pages.stats.locales.${lang}.meta`),
    },
    header: {
      siteTitle: readString(header, "site_title", `root.pages.stats.locales.${lang}.header`),
    },
    intro: readStringArray(statsLocale, "intro", `root.pages.stats.locales.${lang}`),
    sections: {
      wakatime: {
        title: readString(wakatime, "title", `root.pages.stats.locales.${lang}.sections.wakatime`),
        statusText: readString(wakatime, "status_text", `root.pages.stats.locales.${lang}.sections.wakatime`),
        languagesUrl: readString(wakatime, "languages_url", `root.pages.stats.locales.${lang}.sections.wakatime`),
        summaryUrl: readString(wakatime, "summary_url", `root.pages.stats.locales.${lang}.sections.wakatime`),
        ariaLabel: readString(wakatime, "aria_label", `root.pages.stats.locales.${lang}.sections.wakatime`),
        yearsTitle: readString(wakatime, "years_title", `root.pages.stats.locales.${lang}.sections.wakatime`),
        aiLabel: readString(wakatime, "ai_label", `root.pages.stats.locales.${lang}.sections.wakatime`),
        weekTitle: readString(wakatime, "week_title", `root.pages.stats.locales.${lang}.sections.wakatime`),
        hoursUnit: readString(wakatime, "hours_unit", `root.pages.stats.locales.${lang}.sections.wakatime`),
        hoursKey: readString(wakatime, "hours_key", `root.pages.stats.locales.${lang}.sections.wakatime`),
        contributionsKey: readString(
          wakatime,
          "contributions_key",
          `root.pages.stats.locales.${lang}.sections.wakatime`,
        ),
        sinceLabel: readString(wakatime, "since_label", `root.pages.stats.locales.${lang}.sections.wakatime`),
        aiShareLabel: readString(wakatime, "ai_share_label", `root.pages.stats.locales.${lang}.sections.wakatime`),
        busiestLabel: readString(wakatime, "busiest_label", `root.pages.stats.locales.${lang}.sections.wakatime`),
        workdayLabel: readString(wakatime, "workday_label", `root.pages.stats.locales.${lang}.sections.wakatime`),
        weekendChip: readString(wakatime, "weekend_chip", `root.pages.stats.locales.${lang}.sections.wakatime`),
        weekendLabel: readString(wakatime, "weekend_label", `root.pages.stats.locales.${lang}.sections.wakatime`),
      },
      githubCommits: {
        title: readString(githubCommits, "title", `root.pages.stats.locales.${lang}.sections.github_commits`),
        statusText: readString(
          githubCommits,
          "status_text",
          `root.pages.stats.locales.${lang}.sections.github_commits`,
        ),
        contribUrl: readString(
          githubCommits,
          "contrib_url",
          `root.pages.stats.locales.${lang}.sections.github_commits`,
        ),
        sourceLabel: readString(
          githubCommits,
          "source_label",
          `root.pages.stats.locales.${lang}.sections.github_commits`,
        ),
        sourceHref: readString(
          githubCommits,
          "source_href",
          `root.pages.stats.locales.${lang}.sections.github_commits`,
        ),
        sourceText: readString(
          githubCommits,
          "source_text",
          `root.pages.stats.locales.${lang}.sections.github_commits`,
        ),
        heatmapAriaLabel: readString(
          githubCommits,
          "heatmap_aria_label",
          `root.pages.stats.locales.${lang}.sections.github_commits`,
        ),
        legendAriaLabel: readString(
          githubCommits,
          "legend_aria_label",
          `root.pages.stats.locales.${lang}.sections.github_commits`,
        ),
      },
      leetcode: {
        title: readString(leetcode, "title", `root.pages.stats.locales.${lang}.sections.leetcode`),
        copy: readString(leetcode, "copy", `root.pages.stats.locales.${lang}.sections.leetcode`),
        username: readString(leetcode, "username", `root.pages.stats.locales.${lang}.sections.leetcode`),
        apiUrl: readString(leetcode, "api_url", `root.pages.stats.locales.${lang}.sections.leetcode`),
        profileHref: readString(leetcode, "profile_href", `root.pages.stats.locales.${lang}.sections.leetcode`),
        profileLabel: readString(leetcode, "profile_label", `root.pages.stats.locales.${lang}.sections.leetcode`),
        statusText: readString(leetcode, "status_text", `root.pages.stats.locales.${lang}.sections.leetcode`),
      },
      learningPath: {
        title: readString(learningPath, "title", `root.pages.stats.locales.${lang}.sections.learning_path`),
        copy: readString(learningPath, "copy", `root.pages.stats.locales.${lang}.sections.learning_path`),
        href: readString(learningPath, "href", `root.pages.stats.locales.${lang}.sections.learning_path`),
        imageSrc: readString(learningPath, "image_src", `root.pages.stats.locales.${lang}.sections.learning_path`),
        imageAlt: readString(learningPath, "image_alt", `root.pages.stats.locales.${lang}.sections.learning_path`),
      },
      goodreads: {
        title: readString(goodreads, "title", `root.pages.stats.locales.${lang}.sections.goodreads`),
        statusText: readString(goodreads, "status_text", `root.pages.stats.locales.${lang}.sections.goodreads`),
        widgetId: readString(goodreads, "widget_id", `root.pages.stats.locales.${lang}.sections.goodreads`),
        userId: readString(goodreads, "user_id", `root.pages.stats.locales.${lang}.sections.goodreads`),
        userName: readString(goodreads, "user_name", `root.pages.stats.locales.${lang}.sections.goodreads`),
        profileHref: readString(goodreads, "profile_href", `root.pages.stats.locales.${lang}.sections.goodreads`),
        profileLabel: readString(goodreads, "profile_label", `root.pages.stats.locales.${lang}.sections.goodreads`),
        scriptSrc: readString(goodreads, "script_src", `root.pages.stats.locales.${lang}.sections.goodreads`),
      },
      readingStats: {
        title: readString(readingStats, "title", readingStatsPath),
        headlineTotal: readString(readingStats, "headline_total", readingStatsPath),
        headlineBangla: readString(readingStats, "headline_bangla", readingStatsPath),
        headlineYear: readString(readingStats, "headline_year", readingStatsPath),
        banglaLabel: readString(readingStats, "bangla_label", readingStatsPath),
        englishLabel: readString(readingStats, "english_label", readingStatsPath),
        otherLabel: readString(readingStats, "other_label", readingStatsPath),
        chartAriaLabel: readString(readingStats, "chart_aria_label", readingStatsPath),
      },
      githubProfile: {
        title: readString(githubProfile, "title", `root.pages.stats.locales.${lang}.sections.github_profile`),
        statusText: readString(
          githubProfile,
          "status_text",
          `root.pages.stats.locales.${lang}.sections.github_profile`,
        ),
        reposApiUrl: readString(
          githubProfile,
          "repos_api_url",
          `root.pages.stats.locales.${lang}.sections.github_profile`,
        ),
        prsApiUrl: readString(githubProfile, "prs_api_url", `root.pages.stats.locales.${lang}.sections.github_profile`),
        issuesApiUrl: readString(
          githubProfile,
          "issues_api_url",
          `root.pages.stats.locales.${lang}.sections.github_profile`,
        ),
        sourceHref: readString(
          githubProfile,
          "source_href",
          `root.pages.stats.locales.${lang}.sections.github_profile`,
        ),
        sourceText: readString(
          githubProfile,
          "source_text",
          `root.pages.stats.locales.${lang}.sections.github_profile`,
        ),
        reposAriaLabel: readString(
          githubProfile,
          "repos_aria_label",
          `root.pages.stats.locales.${lang}.sections.github_profile`,
        ),
      },
    },
    typing: {
      title: readString(typing, "title", typingPath),
      trackedOn: readString(typing, "tracked_on", typingPath),
      siteName: readString(typing, "site_name", typingPath),
      summary: readString(typing, "summary", typingPath),
      recorded: readString(typing, "recorded", typingPath),
      personalBest: readString(typing, "personal_best", typingPath),
      recentAverage: readString(typing, "recent_average", typingPath),
      allTimeAverage: readString(typing, "all_time_average", typingPath),
      accuracy: readString(typing, "accuracy", typingPath),
      wpm: readString(typing, "wpm", typingPath),
    },
    widgetLabels: Object.fromEntries(
      Object.keys(widgetLabels).map((key) => [key, readString(widgetLabels, key, labelsPath)]),
    ),
    footerHtml: readString(statsLocale, "footer_html", `root.pages.stats.locales.${lang}`),
    homeRoute: routeIndex[lang],
    route: routeStats[lang],
    pageRoutes: routeStats,
  };
}
