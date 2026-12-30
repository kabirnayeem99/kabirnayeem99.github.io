import { displayTitle } from "../../lib/book-title";
import { groupArrivals, sharpCoverUrl } from "../../lib/live-shelf";
import { applyScriptLang } from "../../lib/script-lang";
import { onFirstInteraction } from "./first-interaction";
import { isRecord } from "./guards";
import { setupLastReadSlot } from "./last-read-book";
import { whenIdle } from "./when-idle";

const setUpShelf = (): void => {
  const widget = document.querySelector<HTMLElement>(".goodreads-widget");
  if (!(widget instanceof HTMLElement)) {
    return;
  }

  const scriptSource = document.body.getAttribute("data-goodreads-script-src") ?? null;
  if (typeof scriptSource !== "string" || scriptSource.length === 0) {
    return;
  }

  const widgetId = widget.id === "" ? "default" : widget.id;
  // v6: v5 entries hold new books filed under "date not recorded".
  // v5: earlier reconcile logic could get tricked into permanently caching a bloated,
  // wrongly-ordered widget snapshot (see reconcileBookOrder below) - bump the version so
  // browsers holding that corrupted entry fall back to the correct server-rendered order
  // instead of re-injecting the same junk from Layer 2 on every future load.
  const cacheKey = `goodreads-widget-cache:v6:${widgetId}:${encodeURIComponent(scriptSource)}`;

  interface GoodreadsCacheEntry {
    readonly fetchedAt: number;
    readonly html: string;
    readonly scriptSource: string;
  }

  const hasRenderedBooks = (): boolean => widget.querySelectorAll(".gr_grid_book_container img").length > 0;

  const readCache = (): GoodreadsCacheEntry | null => {
    try {
      const raw = window.localStorage.getItem(cacheKey);
      if (typeof raw !== "string" || raw.length === 0) {
        return null;
      }

      const entry: unknown = JSON.parse(raw);
      if (!isRecord(entry)) {
        return null;
      }

      if (
        typeof entry["fetchedAt"] !== "number" ||
        !Number.isFinite(entry["fetchedAt"]) ||
        typeof entry["html"] !== "string" ||
        entry["html"].length === 0 ||
        typeof entry["scriptSource"] !== "string" ||
        entry["scriptSource"].length === 0
      ) {
        return null;
      }

      return {
        fetchedAt: entry["fetchedAt"],
        html: entry["html"],
        scriptSource: entry["scriptSource"],
      };
    } catch {
      return null;
    }
  };

  const writeCache = (): void => {
    if (!hasRenderedBooks()) {
      return;
    }

    try {
      const entry: GoodreadsCacheEntry = {
        fetchedAt: Date.now(),
        html: widget.innerHTML,
        scriptSource,
      };
      window.localStorage.setItem(cacheKey, JSON.stringify(entry));
    } catch {
      // Ignore localStorage failures and keep runtime behavior.
    }
  };

  const isIndexPage = document.body.getAttribute("data-page-id") === "index";
  // Home and the stats pages show only the newest books, so a fuller response can't say which
  // books are new: they never merge one in (see the layers below).
  const isTrimmed = isIndexPage || document.body.getAttribute("data-page-id") === "stats";
  const statsBooksHref = widget.dataset["statsBooksHref"] ?? null;
  const INDEX_BOOK_LIMIT = 14;

  const applyIndexBookLimit = (): void => {
    if (!isIndexPage || typeof statsBooksHref !== "string" || statsBooksHref.length === 0) {
      return;
    }

    // Keep the server-rendered "show all" card so it can be re-appended after the books.
    const serverPlaceholder = widget.querySelector<HTMLElement>(".gr_grid_book_placeholder");
    serverPlaceholder?.remove();

    // Strip <br> clears and any Goodreads branding links/paragraphs injected by their script.
    widget.querySelectorAll(".gr_grid_book_placeholder, br").forEach((el) => {
      el.remove();
    });
    widget.querySelectorAll<HTMLElement>("a, p").forEach((el) => {
      if (!el.closest(".gr_grid_book_container")) el.remove();
    });

    // Find the book container div (gr_grid_container), fall back to widget root.
    const container = widget.querySelector<HTMLElement>(".gr_grid_container") ?? widget;

    // Trim books beyond the limit.
    container.querySelectorAll<HTMLElement>(".gr_grid_book_container").forEach((el, i) => {
      if (i >= INDEX_BOOK_LIMIT) el.remove();
    });

    // Re-append the show-all card as the last slot on the shelf.
    if (serverPlaceholder instanceof HTMLElement) {
      container.appendChild(serverPlaceholder);
      return;
    }
    const placeholder = document.createElement("div");
    placeholder.className = "gr_grid_book_placeholder";
    const link = document.createElement("a");
    link.className = "shelf-more-card";
    link.href = statsBooksHref;
    const label = document.createElement("span");
    label.className = "shelf-more-label";
    label.textContent = "Show all read books";
    link.appendChild(label);
    placeholder.appendChild(link);
    container.appendChild(placeholder);
  };

  // --- Diffing helpers -----------------------------------------------------
  // Every layer (server-rendered snapshot, cached copy, live Goodreads response)
  // renders the same ".gr_grid_container > .gr_grid_book_container" shape. Instead
  // of blindly overwriting the widget's innerHTML on every layer (which restarts
  // image decoding and causes a visible flash even when nothing changed), we diff
  // book order by href and only touch the DOM when it actually differs.

  const BOOK_SELECTOR = ".gr_grid_book_container";

  const getGridContainer = (root: ParentNode): HTMLElement | null =>
    root.querySelector<HTMLElement>(".gr_grid_container") ??
    (root instanceof HTMLElement && root.classList.contains("gr_grid_container") ? root : null);

  const bookKeyFor = (el: Element): string | null => {
    const href = el.querySelector("a[href]")?.getAttribute("href");
    if (typeof href !== "string" || href.length === 0) {
      return null;
    }
    // Goodreads appends a different utm_source per surface (rss vs grid_widget) to the
    // same review link, so key on the path only - otherwise every book looks "new" the
    // moment the live layer takes over from the static/cached one.
    const queryIndex = href.indexOf("?");
    return queryIndex === -1 ? href : href.slice(0, queryIndex);
  };

  const readBookOrder = (root: ParentNode): string[] => {
    const keys: string[] = [];
    root.querySelectorAll(BOOK_SELECTOR).forEach((el) => {
      const key = bookKeyFor(el);
      if (key !== null) keys.push(key);
    });
    return keys;
  };

  // Live Goodreads markup is a bare cover link; tape a title strip under it so a newly
  // arrived book matches the server-rendered shelf (no read date is available here).
  const tapeBook = (book: HTMLElement): HTMLElement => {
    book.querySelectorAll(".book-catalogue-title").forEach((el) => {
      el.remove();
    });
    const cover = book.querySelector("img");
    if (cover) cover.src = sharpCoverUrl(cover.src);
    const link = book.querySelector<HTMLAnchorElement>("a[href]");
    if (link instanceof HTMLAnchorElement) {
      if (book.querySelector(".book-strip--title") === null) {
        const title = displayTitle(link.getAttribute("title") ?? link.querySelector("img")?.getAttribute("alt") ?? "");
        if (title.length > 0) {
          const strip = document.createElement("span");
          strip.className = "book-strip book-strip--title";
          strip.dir = "auto";
          strip.textContent = title;
          applyScriptLang(strip, title);
          link.after(strip);
        }
      }
      // the shelf's own hover card shows the book; a native tooltip would cover it
      link.removeAttribute("title");
    }
    return book;
  };

  const keyedBooks = (root: ParentNode): Map<string, HTMLElement> => {
    const map = new Map<string, HTMLElement>();
    root.querySelectorAll<HTMLElement>(BOOK_SELECTOR).forEach((el) => {
      const key = bookKeyFor(el);
      if (key !== null && !map.has(key)) map.set(key, el);
    });
    return map;
  };

  // Reconciles `targetGrid` against `sourceGrid`. Existing DOM nodes are never touched -
  // Goodreads' live grid_widget response doesn't reliably honor its own sort=date_read
  // param (shelf entries without an explicit "date read" get interleaved by some other
  // fallback order), so it can't be trusted to reorder books we already know about. It's
  // only ever used to detect books that aren't currently on screen. A book absent from
  // both the DOM and our dated snapshot is more likely an old, undated shelf entry the
  // snapshot generator's RSS fetch never picked up than something freshly read - so, same
  // as the snapshot generator's own convention for undated books, unknowns are appended
  // at the end rather than assumed-recent and pushed to the front.
  // The reading page folds its shelf into one grid per year. Known books stay where they
  // are; new ones join "recently added" at the top, or "date not recorded" at the end
  // when Goodreads lists them below a book we have a date for.
  const updateGroupCount = (group: HTMLElement, total: number): void => {
    const count = group.querySelector<HTMLElement>(".shelf-year-count");
    if (!count) return;
    const { lang } = document.documentElement;
    const locale = lang === "" ? "en" : lang;
    const template =
      new Intl.PluralRules(locale).select(total) === "one" ? count.dataset["countOne"] : count.dataset["countOther"];
    count.textContent = (template ?? "{count}").replace("{count}", new Intl.NumberFormat(locale, { numberingSystem: "latn" }).format(total));
  };

  const addToGroup = (group: HTMLElement, books: readonly HTMLElement[], place: "start" | "end"): boolean => {
    const grid = getGridContainer(group);
    if (!grid || books.length === 0) return false;
    const nodes = books.map((node) => tapeBook(document.importNode(node, true)));
    if (place === "start") grid.prepend(...nodes);
    else grid.append(...nodes);
    group.hidden = false;
    updateGroupCount(group, grid.querySelectorAll(BOOK_SELECTOR).length);
    return true;
  };

  const addToYearShelf = (recentGroup: HTMLElement, undatedGroup: HTMLElement, source: ParentNode): boolean => {
    const live = keyedBooks(source);
    const dated = new Set(
      [...widget.querySelectorAll<HTMLElement>("[data-shelf-dated]")].flatMap((group) => [...keyedBooks(group).keys()]),
    );
    const arrivals = groupArrivals([...live.keys()], new Set(keyedBooks(widget).keys()), dated);
    const nodesFor = (keys: readonly string[]): HTMLElement[] =>
      keys.flatMap((key) => {
        const node = live.get(key);
        return node ? [node] : [];
      });
    const addedRecent = addToGroup(recentGroup, nodesFor(arrivals.recent), "start");
    const addedUndated = addToGroup(undatedGroup, nodesFor(arrivals.undated), "end");
    return addedRecent || addedUndated;
  };

  const mergeBooks = (source: HTMLElement): boolean => {
    const undatedGroup = widget.querySelector<HTMLElement>("[data-shelf-undated]");
    const recentGroup = widget.querySelector<HTMLElement>("[data-shelf-recent]");
    if (recentGroup && undatedGroup) {
      return addToYearShelf(recentGroup, undatedGroup, source);
    }
    const sourceGrid = getGridContainer(source);
    const targetGrid = getGridContainer(widget);
    return sourceGrid && targetGrid ? reconcileBookOrder(targetGrid, sourceGrid) : false;
  };

  const reconcileBookOrder = (targetGrid: HTMLElement, sourceGrid: HTMLElement): boolean => {
    const currentOrder = readBookOrder(targetGrid);
    const existingByKey = keyedBooks(targetGrid);
    const sourceByKey = keyedBooks(sourceGrid);

    const newKeys = readBookOrder(sourceGrid).filter((key) => !existingByKey.has(key));
    if (newKeys.length === 0) {
      return false;
    }

    const enteringNodes: HTMLElement[] = [];
    newKeys.forEach((key) => {
      const fresh = sourceByKey.get(key);
      if (!fresh) return;
      enteringNodes.push(tapeBook(document.importNode(fresh, true)));
    });

    const finalNodes: HTMLElement[] = [
      ...currentOrder.flatMap((key) => {
        const existing = existingByKey.get(key);
        return existing ? [existing] : [];
      }),
      ...enteringNodes,
    ];

    const fragment = document.createDocumentFragment();
    finalNodes.forEach((node) => {
      fragment.appendChild(node);
    });
    Array.from(sourceGrid.children).forEach((child) => {
      if (child instanceof HTMLElement && !child.classList.contains("gr_grid_book_container")) {
        fragment.appendChild(child.cloneNode(true));
      }
    });
    targetGrid.replaceChildren(fragment);

    return true;
  };

  // The home shelf's first slot (last book read) runs its own cache/live layers; see
  // last-read-book.ts. Its cache layer applies right here, before any network.
  const lastReadSlot = isIndexPage ? setupLastReadSlot(widget) : null;

  // --- Layer 1: server-rendered snapshot is already visible. -----------------
  // --- Layer 2: local cache is an instant, unanimated sync-up. --------------
  const cached = readCache();
  const hasMatchingCache = cached !== null && cached.scriptSource === scriptSource;

  // The index widget's DOM is pre-trimmed to INDEX_BOOK_LIMIT books, so `reconcileBookOrder`
  // would see almost every book in a fuller cached/live response as "not currently on
  // screen" and prepend the whole lot in Goodreads' own unreliable order - it can't tell
  // "genuinely new" apart from "just not shown because of the trim". The trimmed widget's
  // server-rendered top slice (already the correct, snapshot-dated order) is left alone;
  // only the untrimmed stats-page widget - where the full known set actually is on
  // screen - gets to accept new books from a fresher response.
  if (hasMatchingCache && !isTrimmed) {
    const parsed = document.createElement("div");
    parsed.innerHTML = cached.html;
    const changed = mergeBooks(parsed);

    // The server-rendered shelf already ships pre-trimmed with its placeholder tile in
    // place, so only rebuild it when the cache actually reordered something - otherwise
    // this would strip and re-append an identical placeholder for no visible reason.
    if (changed) {
      applyIndexBookLimit();
    }
  }

  // --- Layer 3: live Goodreads widget script. --------------------------------
  // Goodreads' script looks up `document.getElementById(widgetId)` and assigns
  // `innerHTML` to whatever it finds. We redirect that single lookup to a detached
  // element so the script's response can be diffed and merged in on our terms,
  // instead of Goodreads blowing away the visible widget the instant it loads.
  const hasInjectedWidgetScript = (): boolean =>
    document.querySelector('script[data-goodreads-widget="true"]') !== null;

  if (hasInjectedWidgetScript()) {
    return;
  }

  const applyLiveResponse = (detached: HTMLElement): void => {
    const sourceGrid = getGridContainer(detached);
    if (sourceGrid) {
      lastReadSlot?.acceptLive(sourceGrid);
    }
    // See the matching guard on the cache layer above: the trimmed index widget can't
    // tell a genuinely new book apart from one merely absent due to the trim, so it
    // never accepts reordering/additions from the live response.
    const changed = !isTrimmed && mergeBooks(detached);

    // Refresh the cache regardless (Goodreads may have swapped a cover edition even
    // when order didn't change), but only touch the placeholder tile when something
    // actually moved - otherwise this is a silent no-op the visitor never sees.
    writeCache();
    if (changed) {
      applyIndexBookLimit();
    }
  };

  const injectScript = (): void => {
    if (hasInjectedWidgetScript()) {
      return;
    }

    const detachedTarget = document.createElement("div");
    const originalGetElementById = document.getElementById.bind(document);
    let restored = false;
    const restoreGetElementById = (): void => {
      if (restored) return;
      restored = true;
      document.getElementById = originalGetElementById;
    };

    document.getElementById = (id: string): HTMLElement | null =>
      id === widgetId ? detachedTarget : originalGetElementById(id);

    const script = document.createElement("script");
    script.async = true;
    script.defer = true;
    script.src = scriptSource;
    script.type = "text/javascript";
    script.dataset["goodreadsWidget"] = "true";
    script.addEventListener("load", () => {
      restoreGetElementById();
      applyLiveResponse(detachedTarget);
    });
    script.addEventListener("error", () => {
      restoreGetElementById();
      applyIndexBookLimit();
    });
    document.body.appendChild(script);
  };

  // The local snapshot is already on the page; only refresh from Goodreads once the
  // reader engages, keeping its script and third-party cookies off the initial load.
  onFirstInteraction(() => {
    whenIdle(injectScript);
  });
};

// Home's shelf opens the page's books with the last one read, so it is set at once; the long
// shelf on the reading page sits far below the opening screen and waits for a quiet moment.
document.addEventListener("DOMContentLoaded", () => {
  if (document.body.getAttribute("data-page-id") === "index") setUpShelf();
  else whenIdle(setUpShelf);
});
