import { mountCodingHeatmap } from "./coding-heatmap";
import { statsLabel } from "./stats-labels";
import {
  addUtcDays,
  dateKey,
  formatDate,
  formatNumber,
  isolate,
  parseDateOnly,
  toSafeNumber,
  toUtcDateOnly,
} from "./stats-utils";
import { isRecord, toArray, toRecord, hasText } from "./guards";
import { personPortfolioSnapshots } from "./stats-snapshots";
import { liveStatus, refreshFailedStatus, savedStatus, unavailableStatus, type SavedFigures } from "./stats-status";

/** The API response; every field is checked where it is read. */
interface GitHubContributionPayload {
  readonly total?: unknown;
  readonly contributions?: unknown;
}

interface GitHubCacheEntry {
  readonly payload: GitHubContributionPayload;
  readonly isFresh: boolean;
  readonly cachedAt: number;
}

interface NormalizedContribution {
  readonly date: Date;
  readonly count: number;
}

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const HEATMAP_SCALE = ["#ebedf0", "#9be9a8", "#40c463", "#30a14e", "#216e39"] as const;

function asElement<T extends Element>(value: T | null): T | null {
  return value instanceof Element ? value : null;
}

/** Draws the commits chart and heatmap; stats-page.ts calls it as the widget nears the screen. */
export function mountGithubCommits(): void {
  const widget = document.querySelector<HTMLElement>("[data-github-commits-widget]");
  if (!(widget instanceof HTMLElement)) {
    return;
  }

  const apiUrl = widget.getAttribute("data-github-contrib-url") ?? "";
  const statusEl = asElement(widget.querySelector<HTMLElement>('[data-role="status"]'));
  const visualsEl = asElement(widget.querySelector<HTMLElement>('[data-role="visuals"]'));
  const summaryEl = asElement(widget.querySelector<HTMLElement>('[data-role="summary-cards"]'));
  const heatmapEl = asElement(widget.querySelector<HTMLElement>('[data-role="heatmap"]'));
  const legendEl = asElement(widget.querySelector<HTMLElement>('[data-role="legend"]'));
  const heatmapWrap = heatmapEl?.closest<HTMLElement>(".github-heatmap-wrap");
  const heatmapScroll = heatmapEl?.parentElement;
  const heatmap =
    heatmapEl && heatmapWrap && heatmapScroll ? mountCodingHeatmap(heatmapWrap, heatmapScroll, heatmapEl) : null;

  const cacheKey = `person-portfolio:github-commits:v1:${encodeURIComponent(apiUrl)}`;

  const setStatus = (message: string, isError: boolean): void => {
    if (!(statusEl instanceof HTMLElement)) {
      return;
    }

    statusEl.textContent = message;
    statusEl.classList.toggle("is-error", isError);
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

  const getStaticSnapshot = (): GitHubContributionPayload | null => {
    // Saved as one count a day from `from`: back into the API's list of days.
    const { total, daily } = personPortfolioSnapshots.githubCommits;
    const start = parseDateOnly(daily.from);
    if (!start) {
      return null;
    }
    const contributions = daily.counts.flatMap((count, index) =>
      count > 0 ? [{ date: dateKey(addUtcDays(start, index)), count }] : [],
    );
    return { total, contributions };
  };

  const readCacheEntry = (): GitHubCacheEntry | null => {
    try {
      const raw = window.localStorage.getItem(cacheKey);
      if (!hasText(raw)) {
        return null;
      }

      const parsed: unknown = JSON.parse(raw);
      if (!isRecord(parsed)) {
        return null;
      }

      const cachedAt = toSafeNumber(parsed["cachedAt"]);
      const payload: GitHubContributionPayload = toRecord(parsed["payload"]);
      const ageMs = cachedAt > 0 ? Date.now() - cachedAt : Number.POSITIVE_INFINITY;
      const isFresh = cachedAt > 0 && ageMs >= 0 && ageMs <= CACHE_TTL_MS;

      return { payload, isFresh, cachedAt };
    } catch {
      return null;
    }
  };

  const writeCache = (payload: GitHubContributionPayload): void => {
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

  const normalizeContributions = (payload: GitHubContributionPayload, todayUtc: Date): NormalizedContribution[] => {
    const normalized: NormalizedContribution[] = [];

    toArray(payload.contributions).forEach((raw) => {
      const item = toRecord(raw);
      const date = parseDateOnly(item["date"]);
      if (!(date instanceof Date) || date.getTime() > todayUtc.getTime()) {
        return;
      }

      normalized.push({
        date,
        count: Math.max(0, Math.round(toSafeNumber(item["count"]))),
      });
    });

    normalized.sort((left, right) => left.date.getTime() - right.date.getTime());
    return normalized;
  };

  const mapContributionsByDate = (items: readonly NormalizedContribution[]): Record<string, number> => {
    return Object.fromEntries(items.map((item) => [dateKey(item.date), item.count]));
  };

  const totalContributionsByYear = (payload: GitHubContributionPayload): number => {
    const yearlyTotals = toRecord(payload.total);
    return Object.keys(yearlyTotals).reduce((sum, year) => {
      return sum + Math.max(0, Math.round(toSafeNumber(yearlyTotals[year])));
    }, 0);
  };

  const sumLastDays = (byDate: Readonly<Record<string, number>>, todayUtc: Date, days: number): number => {
    let total = 0;
    for (let offset = 0; offset < days; offset += 1) {
      const day = addUtcDays(todayUtc, -offset);
      total += toSafeNumber(byDate[dateKey(day)]);
    }
    return total;
  };

  const mostActiveDay = (items: readonly NormalizedContribution[]): NormalizedContribution | null => {
    return items.reduce<NormalizedContribution | null>((best, item) => {
      if (!best || item.count > best.count) {
        return item;
      }
      return best;
    }, null);
  };

  const summaryItem = (label: string, value: string): HTMLDivElement => {
    const card = document.createElement("div");
    card.className = "github-commits-card";

    const title = document.createElement("div");
    title.className = "github-commits-card-label";
    title.textContent = label;

    const text = document.createElement("div");
    text.className = "github-commits-card-value";
    text.textContent = value;

    card.appendChild(title);
    card.appendChild(text);
    return card;
  };

  const renderSummary = (
    payload: GitHubContributionPayload,
    items: readonly NormalizedContribution[],
    byDate: Readonly<Record<string, number>>,
    todayUtc: Date,
  ): void => {
    if (!(summaryEl instanceof HTMLElement)) {
      return;
    }

    const currentYear = String(todayUtc.getUTCFullYear());
    const yearlyTotals = toRecord(payload.total);
    const currentYearTotal = toSafeNumber(yearlyTotals[currentYear]);
    const allTimeTotal = totalContributionsByYear(payload);
    const last30Days = sumLastDays(byDate, todayUtc, 30);
    const best = mostActiveDay(items);

    summaryEl.innerHTML = "";
    summaryEl.appendChild(
      summaryItem(statsLabel("all_time_contributions", "All-time contributions"), formatNumber(allTimeTotal)),
    );
    summaryEl.appendChild(
      summaryItem(
        statsLabel("year_contributions", "{year} contributions").replace("{year}", currentYear),
        formatNumber(currentYearTotal),
      ),
    );
    summaryEl.appendChild(summaryItem(statsLabel("last_30_days", "Last 30 days"), formatNumber(last30Days)));
    summaryEl.appendChild(
      summaryItem(
        statsLabel("most_active_day", "Most active day"),
        best ? `${isolate(formatNumber(best.count))} · ${isolate(formatDate(best.date))}` : "n/a",
      ),
    );
  };

  const renderLegend = (): void => {
    if (!(legendEl instanceof HTMLElement)) {
      return;
    }

    legendEl.innerHTML = "";

    const less = document.createElement("span");
    less.className = "github-heatmap-legend-label";
    less.textContent = statsLabel("less", "Less");
    legendEl.appendChild(less);

    HEATMAP_SCALE.forEach((color, level) => {
      const swatch = document.createElement("span");
      swatch.className = "github-heatmap-legend-swatch";
      swatch.style.backgroundColor = color;
      swatch.dataset["level"] = String(level);
      legendEl.appendChild(swatch);
    });

    const more = document.createElement("span");
    more.className = "github-heatmap-legend-label";
    more.textContent = statsLabel("more", "More");
    legendEl.appendChild(more);
  };

  const render = (payload: GitHubContributionPayload, statusMessage: string, asOf = new Date()): void => {
    const todayUtc = toUtcDateOnly(asOf);
    const items = normalizeContributions(payload, todayUtc);
    const byDate = mapContributionsByDate(items);

    renderSummary(payload, items, byDate, todayUtc);
    heatmap?.update(byDate, todayUtc);
    renderLegend();

    if (visualsEl instanceof HTMLElement) {
      visualsEl.hidden = false;
    }

    setStatus(statusMessage, false);
  };

  const snapshotFigures: SavedFigures = {
    kind: "snapshot",
    savedAt: personPortfolioSnapshots.githubCommits.generatedAt,
  };

  const renderStaticSnapshot = (): boolean => {
    const snapshot = getStaticSnapshot();
    if (!snapshot) {
      return false;
    }

    try {
      render(snapshot, savedStatus("GitHub", snapshotFigures), new Date(snapshotFigures.savedAt));
      return true;
    } catch {
      return false;
    }
  };

  const renderCacheEntry = (cacheEntry: GitHubCacheEntry): boolean => {
    try {
      render(
        cacheEntry.payload,
        savedStatus("GitHub", { kind: "cache", savedAt: cacheEntry.cachedAt }),
        new Date(cacheEntry.cachedAt === 0 ? Date.now() : cacheEntry.cachedAt),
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

  fetchJsonWithTimeout(apiUrl, 12_000)
    .then((payload) => {
      const safePayload: GitHubContributionPayload = toRecord(payload);
      writeCache(safePayload);
      render(safePayload, liveStatus("GitHub"));
    })
    .catch(() => {
      if (cacheEntry && hasRenderedCache) {
        setStatus(refreshFailedStatus("GitHub", { kind: "cache", savedAt: cacheEntry.cachedAt }), false);
        return;
      }

      if (hasStaticSnapshot) {
        setStatus(refreshFailedStatus("GitHub", snapshotFigures), false);
        return;
      }

      if (visualsEl instanceof HTMLElement) {
        visualsEl.hidden = true;
      }

      setStatus(unavailableStatus("GitHub"), true);
    });
}
