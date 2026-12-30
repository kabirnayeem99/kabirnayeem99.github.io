import { paperOf } from "../../lib/papers";
import { statsLabel } from "./stats-labels";
import starSvg from "@material-symbols/svg-400/rounded/star.svg?raw";
import { chartColor } from "./chart-ink";
import { isRecord, toArray, toRecord, hasText } from "./guards";
import { formatNumber, toSafeNumber } from "./stats-utils";
import { personPortfolioSnapshots } from "./stats-snapshots";
import { liveStatus, refreshFailedStatus, savedStatus, unavailableStatus, type SavedFigures } from "./stats-status";

interface GitHubRepo {
  readonly name: string;
  readonly description: string;
  readonly stars: number;
  readonly language: string | null;
  readonly htmlUrl: string;
}

interface GitHubProfilePayload {
  readonly repos: readonly GitHubRepo[];
  readonly mergedPrs: number;
  readonly issuesOpened: number;
  readonly languages: Readonly<Record<string, number>>;
}

interface GitHubProfileCacheEntry {
  readonly payload: GitHubProfilePayload;
  readonly isFresh: boolean;
  readonly cachedAt: number;
}

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

function safeString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function isRepo(value: unknown): value is GitHubRepo {
  return (
    isRecord(value) &&
    typeof value["name"] === "string" &&
    typeof value["description"] === "string" &&
    typeof value["stars"] === "number" &&
    (typeof value["language"] === "string" || value["language"] === null) &&
    typeof value["htmlUrl"] === "string"
  );
}

function toLanguageCounts(value: unknown): Record<string, number> {
  return Object.fromEntries(
    Object.entries(toRecord(value)).filter((entry): entry is [string, number] => typeof entry[1] === "number"),
  );
}

/** Reads a payload in this module's own shape: the bundled snapshot, or the browser cache. */
function toProfilePayload(source: Record<string, unknown>): GitHubProfilePayload {
  return {
    repos: toArray(source["repos"]).filter(isRepo),
    mergedPrs: Math.max(0, Math.round(toSafeNumber(source["mergedPrs"]))),
    issuesOpened: Math.max(0, Math.round(toSafeNumber(source["issuesOpened"]))),
    languages: toLanguageCounts(source["languages"]),
  };
}

/** Draws the repositories; stats-page.ts calls it as the widget nears the screen. */
export function mountGithubProfile(): void {
  const widget = document.querySelector<HTMLElement>("[data-github-profile-widget]");
  if (!(widget instanceof HTMLElement)) {
    return;
  }

  const reposApiUrl = widget.getAttribute("data-repos-api-url") ?? "";
  const prsApiUrl = widget.getAttribute("data-prs-api-url") ?? "";
  const issuesApiUrl = widget.getAttribute("data-issues-api-url") ?? "";
  const statusEl = widget.querySelector<HTMLElement>('[data-role="status"]');
  const visualsEl = widget.querySelector<HTMLElement>('[data-role="visuals"]');
  const statsEl = widget.querySelector<HTMLElement>('[data-role="summary-cards"]');
  const reposEl = widget.querySelector<HTMLElement>('[data-role="repos"]');

  const cacheKey = `person-portfolio:github-profile:v1:${encodeURIComponent(reposApiUrl)}`;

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

  const normalizeAllRepos = (raw: unknown): readonly GitHubRepo[] => {
    return toArray(raw)
      .map((item): GitHubRepo | null => {
        if (!isRecord(item)) {
          return null;
        }
        if (item["fork"] === true) {
          return null;
        }
        const name = safeString(item["name"]);
        if (name === "") {
          return null;
        }

        return {
          name,
          description: safeString(item["description"]),
          stars: Math.max(0, Math.round(toSafeNumber(item["stargazers_count"]))),
          language: typeof item["language"] === "string" && item["language"].length > 0 ? item["language"] : null,
          htmlUrl: safeString(item["html_url"]),
        };
      })
      .filter((r): r is GitHubRepo => r !== null)
      .sort((a, b) => b.stars - a.stars);
  };

  const aggregateLanguages = (repos: readonly GitHubRepo[]): Record<string, number> => {
    const counts: Record<string, number> = {};
    repos.forEach((repo) => {
      if (hasText(repo.language)) {
        counts[repo.language] = (counts[repo.language] ?? 0) + 1;
      }
    });
    return counts;
  };

  const getStaticSnapshot = (): GitHubProfilePayload | null => {
    const snap: unknown = personPortfolioSnapshots.githubProfile;
    return isRecord(snap) ? toProfilePayload(snap) : null;
  };

  const readCacheEntry = (): GitHubProfileCacheEntry | null => {
    try {
      const raw = window.localStorage.getItem(cacheKey);
      if (!hasText(raw)) {
        return null;
      }

      const parsed: unknown = JSON.parse(raw);
      if (!isRecord(parsed) || !isRecord(parsed["payload"])) {
        return null;
      }

      const { repos, languages } = parsed["payload"];
      if (!Array.isArray(repos) || !isRecord(languages)) {
        return null;
      }

      const payload = toProfilePayload(parsed["payload"]);
      const cachedAt = toSafeNumber(parsed["cachedAt"]);
      const ageMs = cachedAt > 0 ? Date.now() - cachedAt : Number.POSITIVE_INFINITY;
      const isFresh = cachedAt > 0 && ageMs >= 0 && ageMs <= CACHE_TTL_MS;

      return { payload, isFresh, cachedAt };
    } catch {
      return null;
    }
  };

  const writeCache = (payload: GitHubProfilePayload): void => {
    try {
      window.localStorage.setItem(cacheKey, JSON.stringify({ cachedAt: Date.now(), payload }));
    } catch {
      // localStorage may be unavailable or quota-limited.
    }
  };

  /** The six most used languages, in the order their colours follow. */
  const topLanguages = (languages: Readonly<Record<string, number>>): [string, number][] =>
    Object.entries(languages)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 6);

  const profileCard = (label: string, value: string): HTMLDivElement => {
    const card = document.createElement("div");
    card.className = "github-profile-card";

    const lbl = document.createElement("div");
    lbl.className = "github-profile-card-label";
    lbl.textContent = label;

    const val = document.createElement("div");
    val.className = "github-profile-card-value";
    val.textContent = value;

    card.appendChild(lbl);
    card.appendChild(val);
    return card;
  };

  const renderStats = (payload: GitHubProfilePayload): void => {
    if (!(statsEl instanceof HTMLElement)) {
      return;
    }
    statsEl.innerHTML = "";
    statsEl.appendChild(profileCard(statsLabel("merged_prs", "Merged PRs"), formatNumber(payload.mergedPrs)));
    statsEl.appendChild(profileCard(statsLabel("issues_opened", "Issues opened"), formatNumber(payload.issuesOpened)));
  };

  const createStarIcon = (): Element => {
    const template = document.createElement("template");
    template.innerHTML = starSvg;
    const icon = template.content.firstElementChild;
    if (!icon) {
      throw new Error("Star icon has no root element");
    }
    icon.setAttribute("class", "icon");
    icon.setAttribute("role", "img");
    icon.setAttribute("aria-label", "Stars");
    return icon;
  };

  const renderRepos = (repos: readonly GitHubRepo[], languages: Readonly<Record<string, number>>): void => {
    if (!(reposEl instanceof HTMLElement)) {
      return;
    }
    reposEl.innerHTML = "";
    const charted = topLanguages(languages).map(([name]) => name);

    repos.forEach((repo, index) => {
      const card = document.createElement("div");
      card.className = `github-repo-card ${paperOf(index)}`;

      const header = document.createElement("div");
      header.className = "github-repo-card-header";

      const nameLink = document.createElement("a");
      nameLink.className = "github-repo-card-name";
      nameLink.href = repo.htmlUrl;
      nameLink.target = "_blank";
      nameLink.rel = "noreferrer";
      nameLink.textContent = repo.name;
      header.appendChild(nameLink);

      const stars = document.createElement("span");
      stars.className = "github-repo-card-stars";
      stars.append(createStarIcon(), ` ${formatNumber(repo.stars)}`);
      header.appendChild(stars);

      card.appendChild(header);

      if (repo.description !== "") {
        const desc = document.createElement("p");
        desc.className = "github-repo-card-desc";
        desc.textContent = repo.description;
        card.appendChild(desc);
      }

      if (hasText(repo.language)) {
        const langBadge = document.createElement("span");
        langBadge.className = "github-repo-card-lang";

        const dot = document.createElement("span");
        dot.className = "github-repo-card-lang-dot";
        // One colour per top language; a language outside them gets a neutral dot.
        const slot = charted.indexOf(repo.language);
        dot.style.backgroundColor = slot >= 0 ? chartColor(slot) : "var(--faint)";

        langBadge.appendChild(dot);
        langBadge.appendChild(document.createTextNode(repo.language));
        card.appendChild(langBadge);
      }

      reposEl.appendChild(card);
    });
  };

  const render = (payload: GitHubProfilePayload, statusMessage: string): void => {
    renderStats(payload);
    renderRepos(payload.repos, payload.languages);

    if (visualsEl instanceof HTMLElement) {
      visualsEl.hidden = false;
    }

    setStatus(statusMessage, false);
  };

  const snapshotFigures: SavedFigures = {
    kind: "snapshot",
    savedAt: personPortfolioSnapshots.githubProfile.generatedAt,
  };

  const renderStaticSnapshot = (): boolean => {
    const snapshot = getStaticSnapshot();
    if (!snapshot) {
      return false;
    }
    try {
      render(snapshot, savedStatus("GitHub", snapshotFigures));
      return true;
    } catch {
      return false;
    }
  };

  const renderCacheEntry = (entry: GitHubProfileCacheEntry): boolean => {
    try {
      render(entry.payload, savedStatus("GitHub", { kind: "cache", savedAt: entry.cachedAt }));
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

  Promise.all([
    fetchJsonWithTimeout(reposApiUrl, 10_000),
    fetchJsonWithTimeout(prsApiUrl, 10_000),
    fetchJsonWithTimeout(issuesApiUrl, 10_000),
  ])
    .then(([reposRaw, prsRaw, issuesRaw]) => {
      const allRepos = normalizeAllRepos(reposRaw);
      const topRepos = allRepos.slice(0, 6);
      const languages = aggregateLanguages(allRepos);
      const mergedPrs = Math.max(0, Math.round(toSafeNumber(isRecord(prsRaw) ? prsRaw["total_count"] : 0)));
      const issuesOpened = Math.max(0, Math.round(toSafeNumber(isRecord(issuesRaw) ? issuesRaw["total_count"] : 0)));
      const payload: GitHubProfilePayload = {
        repos: topRepos,
        mergedPrs,
        issuesOpened,
        languages,
      };
      writeCache(payload);
      render(payload, liveStatus("GitHub"));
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
