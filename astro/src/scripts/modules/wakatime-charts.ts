import { localUnits, statsLabel } from "./stats-labels";
import { formatDate, formatPercent, isolate, parseDateOnly, toSafeNumber } from "./stats-utils";
import { isRecord, toArray, toRecord, hasText } from "./guards";
import { personPortfolioSnapshots } from "./stats-snapshots";
import { liveStatus, refreshFailedStatus, savedStatus, unavailableStatus, type SavedFigures } from "./stats-status";

/** The API responses; every field is checked where it is read. */
interface WakatimeLanguagePayload {
  readonly data?: unknown;
}

interface WakatimeSummaryPayload {
  readonly data?: unknown;
}

interface WakatimeCachedPayload {
  readonly languagePayload: WakatimeLanguagePayload;
  readonly summaryPayload: WakatimeSummaryPayload;
}

interface WakatimeCacheEntry {
  readonly payload: WakatimeCachedPayload;
  readonly isFresh: boolean;
  readonly cachedAt: number;
}

interface LanguageItem {
  readonly name: string;
  readonly percent: number;
}

/** A language on the board: its share of my coding time, and my public repositories in it. */
interface LanguageRow {
  readonly name: string;
  readonly percent: number;
  readonly repos: number;
}

/** Language name → its mark in /assets/images/lang (simple-icons, CC0), drawn in the text's ink. */
const LANGUAGE_ICONS: Readonly<Record<string, string>> = {
  kotlin: "kotlin",
  dart: "dart",
  java: "java",
  "c++": "cpp",
  c: "c",
  python: "python",
  swift: "swift",
  go: "go",
  typescript: "typescript",
  javascript: "javascript",
  rust: "rust",
  php: "php",
  groovy: "groovy",
  html: "html",
  css: "css",
};

/** A language shows if I spend a real share of time in it or keep a few repositories in it. */
const MIN_PERCENT = 1;
const MIN_REPOS = 2;
const MAX_ROWS = 8;

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const EXCLUDED_LANGUAGE_NAMES: ReadonlySet<string> = new Set([
  "html",
  "xml",
  "gradle",
  "other",
  "markdown",
  "groovy",
  "yaml",
  "toml",
  "blade template",
  "css",
  "bash",
  "shell script",
  "zsh",
  "sh",
]);

const EXCLUDED_LANGUAGE_KEYWORDS = [
  "template",
  "config",
  "project",
  "properties",
  "gitignore",
  "text",
  "json",
  "svg",
  "image",
  "csv",
  "ini",
  "plist",
  "xcode",
  "cocoapods",
  "editorconfig",
  "asset catalog",
  "font",
  "module",
  "file",
] as const;

/** Text or a number as written; anything else gets the fallback. */
function displayText(value: unknown, fallback = "n/a"): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : fallback;
}

/** Takes "2023-07-29" or a full ISO timestamp; only the (UTC) day is shown. */
function formatIsoDay(isoDate: unknown): string {
  const date = parseDateOnly(typeof isoDate === "string" ? isoDate.slice(0, 10) : "");
  return date ? formatDate(date) : "n/a";
}

/** Draws the WakaTime widget; stats-page.ts loads this module as the widget nears the screen. */
export function mountWakatimeCharts(): void {
  const widget = document.querySelector<HTMLElement>("[data-wakatime-widget]");
  if (!(widget instanceof HTMLElement)) {
    return;
  }

  const languagesUrl = widget.getAttribute("data-wakatime-languages-url") ?? "";
  const summaryUrl = widget.getAttribute("data-wakatime-summary-url") ?? "";

  const statusEl = widget.querySelector<HTMLElement>('[data-role="status"]');
  const visualsEl = widget.querySelector<HTMLElement>('[data-role="visuals"]');
  const languageChartEl = widget.querySelector<HTMLElement>('[data-role="language-chart"]');
  const summaryEl = widget.querySelector<HTMLElement>('[data-role="summary-cards"]');

  const cacheKey = `person-portfolio:wakatime:v1:${encodeURIComponent(languagesUrl)}:${encodeURIComponent(summaryUrl)}`;

  const normalizeLanguageName = (name: string): string => name.trim().toLowerCase();

  const shouldExcludeLanguage = (name: string): boolean => {
    const normalized = normalizeLanguageName(name);
    if (normalized.length === 0) {
      return true;
    }

    if (EXCLUDED_LANGUAGE_NAMES.has(normalized)) {
      return true;
    }

    return EXCLUDED_LANGUAGE_KEYWORDS.some((keyword) => normalized.includes(keyword));
  };

  const setStatus = (message: string, isError: boolean): void => {
    if (!(statusEl instanceof HTMLElement)) {
      return;
    }

    statusEl.textContent = message;
    statusEl.classList.toggle("is-error", isError);
    statusEl.hidden = message.length === 0;
  };

  const fetchJsonWithTimeout = async (url: string, timeoutMs: number): Promise<unknown> => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => {
      controller.abort();
    }, timeoutMs);

    try {
      const response = await fetch(url, {
        mode: "cors",
        cache: "no-store",
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      return await response.json();
    } finally {
      window.clearTimeout(timeoutId);
    }
  };

  const fetchWakatime = async (url: string): Promise<unknown> => {
    return fetchJsonWithTimeout(url, 10_000);
  };

  const getStaticSnapshot = (): WakatimeCachedPayload | null => {
    const snapshot = personPortfolioSnapshots.wakatime;
    if (!isRecord(snapshot)) {
      return null;
    }

    if (!isRecord(snapshot.languagePayload) || !isRecord(snapshot.summaryPayload)) {
      return null;
    }

    return {
      languagePayload: snapshot.languagePayload,
      summaryPayload: snapshot.summaryPayload,
    };
  };

  const readCacheEntry = (): WakatimeCacheEntry | null => {
    try {
      const raw = window.localStorage.getItem(cacheKey);
      if (!hasText(raw)) {
        return null;
      }

      const parsed: unknown = JSON.parse(raw);
      if (!isRecord(parsed) || !isRecord(parsed["payload"])) {
        return null;
      }

      const payload = parsed["payload"];
      if (!isRecord(payload["languagePayload"]) || !isRecord(payload["summaryPayload"])) {
        return null;
      }

      const cachedAt = toSafeNumber(parsed["cachedAt"]);
      const ageMs = cachedAt > 0 ? Date.now() - cachedAt : Number.POSITIVE_INFINITY;
      const isFresh = cachedAt > 0 && ageMs >= 0 && ageMs <= CACHE_TTL_MS;

      return {
        payload: {
          languagePayload: payload["languagePayload"],
          summaryPayload: payload["summaryPayload"],
        },
        isFresh,
        cachedAt,
      };
    } catch {
      return null;
    }
  };

  const writeCache = (payload: WakatimeCachedPayload): void => {
    try {
      window.localStorage.setItem(
        cacheKey,
        JSON.stringify({
          cachedAt: Date.now(),
          payload,
        }),
      );
    } catch {
      // localStorage may be unavailable or quota-limited.
    }
  };

  const normalizeLanguages = (payload: WakatimeLanguagePayload): LanguageItem[] => {
    return toArray(payload.data)
      .map(toRecord)
      .map((item) => ({
        name: displayText(item["name"], "Unknown"),
        percent: toSafeNumber(item["percent"]),
      }))
      .filter((item) => item.percent > 0 && !shouldExcludeLanguage(item.name))
      .sort((left, right) => right.percent - left.percent);
  };

  /** WakaTime's time shares joined with the repositories GitHub counts per language. */
  const languageRows = (languages: readonly LanguageItem[]): LanguageRow[] => {
    const repos = new Map(
      Object.entries(personPortfolioSnapshots.githubProfile.languages)
        .filter(([name]) => !shouldExcludeLanguage(name))
        .map(([name, count]) => [normalizeLanguageName(name), { name, count }]),
    );
    const rows: LanguageRow[] = languages.map((item) => {
      const key = normalizeLanguageName(item.name);
      const count = repos.get(key)?.count ?? 0;
      repos.delete(key);
      return { name: item.name, percent: item.percent, repos: count };
    });
    for (const { name, count } of repos.values()) rows.push({ name, percent: 0, repos: count });
    return rows
      .filter((row) => row.percent >= MIN_PERCENT || row.repos >= MIN_REPOS)
      .sort((a, b) => (b.percent === a.percent ? b.repos - a.repos : b.percent - a.percent))
      .slice(0, MAX_ROWS);
  };

  const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ""): HTMLElementTagNameMap[K] => {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== "") node.textContent = text;
    return node;
  };

  /** The language's mark, or its first letters in a ring when there is none. */
  const languageIcon = (name: string, className: string): HTMLElement => {
    const file = LANGUAGE_ICONS[normalizeLanguageName(name)];
    if (file === undefined) return element("span", `${className} lang-mono`, name.slice(0, 2));
    const icon = element("i", className);
    icon.style.setProperty("--icon", `url("/assets/images/lang/${file}.svg")`);
    return icon;
  };

  const repoText = (count: number): string =>
    `${String(count)} ${count === 1 ? statsLabel("repo", "repo") : statsLabel("repos", "repos")}`;

  const shareText = (percent: number): string =>
    statsLabel("coding_share", "{percent} of my coding time").replace("{percent}", formatPercent(percent));

  /** One board for both: the top language large, then a row a language, time solid, repos hatched. */
  const renderLanguageBoard = (languages: readonly LanguageItem[]): void => {
    if (!(languageChartEl instanceof HTMLElement)) {
      return;
    }
    const rows = languageRows(languages);
    const [top] = rows;
    languageChartEl.innerHTML = "";
    if (top === undefined) {
      return;
    }
    const maxPercent = Math.max(...rows.map((row) => row.percent), 1);
    const maxRepos = Math.max(...rows.map((row) => row.repos), 1);

    const lead = element("div", "lang-lead");
    lead.appendChild(languageIcon(top.name, "lang-lead-icon"));
    const leadText = element("div", "lang-lead-text");
    leadText.appendChild(element("span", "lang-lead-kicker", statsLabel("most_used", "Most used")));
    leadText.appendChild(element("strong", "lang-lead-name", top.name));
    leadText.appendChild(element("span", "lang-lead-note", `${shareText(top.percent)} · ${repoText(top.repos)}`));
    lead.appendChild(leadText);

    const keys = element("div", "lang-keys");
    keys.setAttribute("aria-hidden", "true");
    keys.appendChild(element("span", "lang-key lang-key--time", statsLabel("time_key", "Time coding")));
    keys.appendChild(element("span", "lang-key lang-key--repos", statsLabel("repos_key", "Repos on GitHub")));

    const list = element("ol", "lang-board");
    for (const row of rows) {
      const item = element("li", "lang-row");
      item.setAttribute("aria-label", `${row.name}: ${shareText(row.percent)}, ${repoText(row.repos)}`);
      item.appendChild(languageIcon(row.name, "lang-icon"));
      item.appendChild(element("span", "lang-name", row.name));
      const time = element("span", "lang-bar lang-bar--time");
      time.style.setProperty("--share", (row.percent / maxPercent).toFixed(3));
      item.appendChild(time);
      item.appendChild(element("span", "lang-num lang-num--time", row.percent > 0 ? formatPercent(row.percent) : "–"));
      const repos = element("span", "lang-bar lang-bar--repos");
      repos.style.setProperty("--share", (row.repos / maxRepos).toFixed(3));
      item.appendChild(repos);
      list.appendChild(item);
    }

    languageChartEl.append(lead, keys, list);
    languageChartEl.hidden = false;
  };

  const summaryItem = (label: string, value: string): HTMLDivElement => {
    const card = document.createElement("div");
    card.className = "wakatime-card";

    const title = document.createElement("div");
    title.className = "wakatime-card-label";
    title.textContent = label;

    const text = document.createElement("div");
    text.className = "wakatime-card-value";
    text.textContent = value === "" ? "n/a" : value;

    card.appendChild(title);
    card.appendChild(text);
    return card;
  };

  const renderSummary = (payload: WakatimeSummaryPayload): void => {
    if (!(summaryEl instanceof HTMLElement)) {
      return;
    }

    const data = toRecord(payload.data);
    const total = toRecord(data["grand_total"]);
    const best = toRecord(data["best_day"]);
    const range = toRecord(data["range"]);
    const hasBestDate = Boolean(best["date"]);
    const hasRangeEnd = Boolean(range["end"]);

    summaryEl.innerHTML = "";
    summaryEl.appendChild(
      summaryItem(
        statsLabel("total_coded", "Total coded"),
        isolate(
          localUnits(
            displayText(total["human_readable_total_including_other_language"] ?? total["human_readable_total"]),
          ),
        ),
      ),
    );

    summaryEl.appendChild(
      summaryItem(
        statsLabel("daily_average", "Daily average"),
        isolate(
          localUnits(
            displayText(
              total["human_readable_daily_average_including_other_language"] ?? total["human_readable_daily_average"],
            ),
          ),
        ),
      ),
    );

    summaryEl.appendChild(
      summaryItem(
        statsLabel("best_day", "Best day"),
        `${isolate(localUnits(displayText(best["text"])))}${hasBestDate ? ` · ${isolate(formatIsoDay(best["date"]))}` : ""}`,
      ),
    );

    summaryEl.appendChild(
      summaryItem(
        statsLabel("tracking_range", "Tracking range"),
        `${isolate(formatIsoDay(range["start"]))}${hasRangeEnd ? ` – ${isolate(formatIsoDay(range["end"]))}` : ""}`,
      ),
    );
  };

  const renderFromPayloads = (
    languagePayload: WakatimeLanguagePayload,
    summaryPayload: WakatimeSummaryPayload,
    statusMessage: string,
  ): void => {
    const languages = normalizeLanguages(languagePayload);
    if (languages.length === 0) {
      throw new Error("No language data available");
    }

    renderLanguageBoard(languages);
    renderSummary(summaryPayload);
    setStatus(statusMessage, false);

    if (visualsEl instanceof HTMLElement) {
      visualsEl.hidden = false;
    }
  };

  const snapshotFigures: SavedFigures = {
    kind: "snapshot",
    savedAt: personPortfolioSnapshots.wakatime.generatedAt,
  };

  const renderStaticSnapshot = (): boolean => {
    const snapshot = getStaticSnapshot();
    if (!snapshot) {
      return false;
    }

    try {
      renderFromPayloads(snapshot.languagePayload, snapshot.summaryPayload, savedStatus("WakaTime", snapshotFigures));
      return true;
    } catch {
      return false;
    }
  };

  const renderCacheEntry = (cacheEntry: WakatimeCacheEntry): boolean => {
    try {
      renderFromPayloads(
        cacheEntry.payload.languagePayload,
        cacheEntry.payload.summaryPayload,
        savedStatus("WakaTime", { kind: "cache", savedAt: cacheEntry.cachedAt }),
      );
      return true;
    } catch {
      return false;
    }
  };

  const hasStaticSnapshot = renderStaticSnapshot();
  const cacheEntry = readCacheEntry();
  let hasRenderedCache = false;
  let hasFreshCache = false;

  if (cacheEntry) {
    hasRenderedCache = renderCacheEntry(cacheEntry);
    hasFreshCache = hasRenderedCache && cacheEntry.isFresh;
  }

  if (hasFreshCache) {
    return;
  }

  Promise.all([fetchWakatime(languagesUrl), fetchWakatime(summaryUrl)])
    .then((results) => {
      const languagePayload: WakatimeLanguagePayload = toRecord(results[0]);
      const summaryPayload: WakatimeSummaryPayload = toRecord(results[1]);

      const cachePayload: WakatimeCachedPayload = {
        languagePayload,
        summaryPayload,
      };

      writeCache(cachePayload);
      renderFromPayloads(languagePayload, summaryPayload, liveStatus("WakaTime"));
    })
    .catch(() => {
      if (cacheEntry && hasRenderedCache) {
        setStatus(refreshFailedStatus("WakaTime", { kind: "cache", savedAt: cacheEntry.cachedAt }), false);
        return;
      }

      if (hasStaticSnapshot) {
        setStatus(refreshFailedStatus("WakaTime", snapshotFigures), false);
        return;
      }

      setStatus(unavailableStatus("WakaTime"), true);
      if (visualsEl instanceof HTMLElement) {
        visualsEl.hidden = true;
      }
    });
}
