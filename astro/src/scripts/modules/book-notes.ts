// The home shelf's book notes: a short card beside each favourite on hover or keyboard focus
// (home.css .bn). The text is not in the page; it comes from /assets/data/book-notes-<lang>.json
// (src/pages/assets/data) the first time the reader moves, scrolls or types, well before a
// hover, and each cover gets its card then. Without scripts the shelf simply has no notes.
import { onFirstInteraction } from "./first-interaction";
import { isRecord } from "./guards";

type Notes = ReadonlyMap<string, readonly [what: string, why: string]>;

function parseNotes(value: unknown): Notes {
  const notes = new Map<string, readonly [string, string]>();
  if (!isRecord(value) || Array.isArray(value)) return notes;
  for (const [cover, note] of Object.entries(value)) {
    if (Array.isArray(note) && typeof note[0] === "string" && typeof note[1] === "string") {
      notes.set(cover, [note[0], note[1]]);
    }
  }
  return notes;
}

function attach(widget: HTMLElement, notes: Notes): void {
  let index = 0;
  for (const book of widget.querySelectorAll<HTMLElement>("[data-shelf-pick]")) {
    const link = book.querySelector<HTMLAnchorElement>(":scope > a");
    const cover = link?.querySelector("img")?.getAttribute("src")?.split("/").pop();
    const note = cover === undefined ? undefined : notes.get(cover);
    if (!link || note === undefined || book.querySelector(":scope > .bn")) continue;
    // an index card: the title, what the book is, then why read it
    const card = document.createElement("span");
    card.className = "bn";
    card.id = `bn${index++}`;
    card.setAttribute("aria-hidden", "true");
    const title = document.createElement("b");
    const strip = book.querySelector(".book-strip--title");
    title.textContent = strip?.textContent ?? "";
    title.dir = "auto";
    const lang = strip?.getAttribute("lang");
    if (lang !== null && lang !== undefined) title.lang = lang;
    const what = document.createElement("span");
    what.textContent = note[0];
    const why = document.createElement("i");
    why.textContent = note[1];
    card.append(title, " ", what, " ", why);
    book.append(card);
    link.setAttribute("aria-describedby", card.id);
  }
}

// Covers stand in rows of differing widths, so whether a card fits beside its cover (or, on
// phones, dropped over it from its start edge) is measured as it opens; data-flip sends it
// the other way.
const besideCover = window.matchMedia("(min-width: 761px)");

function place(book: HTMLElement): void {
  const card = book.querySelector<HTMLElement>(":scope > .bn");
  if (card === null) return;
  const rect = book.getBoundingClientRect();
  const viewport = document.documentElement.clientWidth;
  const rtl = getComputedStyle(book).direction === "rtl";
  const before = rtl ? viewport - rect.right : rect.left;
  const after = rtl ? rect.left : viewport - rect.right;
  const room = besideCover.matches ? after : viewport - before;
  book.toggleAttribute("data-flip", room < card.offsetWidth + (besideCover.matches ? 24 : 8));
}

function onApproach(event: Event): void {
  const { target } = event;
  if (!(target instanceof Element)) return;
  const book = target.closest<HTMLElement>("[data-shelf-pick]");
  if (book !== null) place(book);
}

const widget = document.querySelector<HTMLElement>(".goodreads-widget[data-shelf-picks]");
if (widget !== null) {
  widget.addEventListener("pointerover", onApproach);
  widget.addEventListener("focusin", onApproach);
  const { lang } = document.documentElement;
  const load = async (): Promise<void> => {
    try {
      const response = await fetch(`/assets/data/book-notes-${lang === "" ? "en" : lang}.json`);
      if (response.ok) attach(widget, parseNotes(await response.json()));
    } catch {
      // Offline or blocked: the shelf works without its notes.
    }
  };
  onFirstInteraction(() => {
    void load();
  });
}
