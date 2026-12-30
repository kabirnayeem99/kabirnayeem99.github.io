// Projects: the search box and the filter chips. The choice is kept in the address
// (?q=&type=&tech=), so a filtered page can be shared, reloaded and gone back to.
import { matchesProject, searchable, type ProjectQuery } from "../../lib/project-match";

const gallery = document.querySelector<HTMLElement>("[data-project-gallery]");
const input = gallery?.querySelector<HTMLInputElement>("[data-filter-search]");
const count = gallery?.querySelector<HTMLElement>("[data-filter-count]");
const none = gallery?.querySelector<HTMLElement>("[data-filter-none]");

if (gallery && input && count && none) {
  const cards = [...gallery.querySelectorAll<HTMLElement>("[data-project]")].map((element) => ({
    element,
    kind: element.dataset["kind"] ?? "",
    tech: (element.dataset["tech"] ?? "").split("|"),
    text: searchable(`${element.textContent} ${element.dataset["search"] ?? ""}`),
  }));
  const chips = [...gallery.querySelectorAll<HTMLButtonElement>("[data-filter]")].map((element) => ({
    element,
    facet: element.dataset["filter"] === "kind" ? ("kind" as const) : ("tech" as const),
    value: element.dataset["value"] ?? "",
  }));
  const clears = gallery.querySelectorAll<HTMLButtonElement>("[data-filter-clear]");

  /** A value from the address, if there is a chip for it. */
  const known = (facet: "kind" | "tech", value: string | null): string =>
    chips.some((chip) => chip.facet === facet && chip.value === value) ? (value ?? "") : "";

  let query: ProjectQuery = { search: "", kind: "", tech: "" };

  const show = (): void => {
    let shown = 0;
    for (const card of cards) {
      const visible = matchesProject(card, query);
      card.element.hidden = !visible;
      if (visible) shown += 1;
    }
    for (const { element, facet, value } of chips) {
      const pressed = query[facet] === value;
      element.setAttribute("aria-pressed", String(pressed));
      // a chip that would leave nothing cannot be chosen
      element.disabled = !pressed && value !== "" && !cards.some((card) => matchesProject(card, { ...query, [facet]: value }));
    }
    const text = (count.dataset["template"] ?? "")
      .replace("{shown}", String(shown))
      .replace("{total}", String(cards.length));
    if (count.textContent !== text) count.textContent = text;
    none.hidden = shown > 0;
    const idle = query.search.trim() === "" && query.kind === "" && query.tech === "";
    clears.forEach((button) => { button.hidden = idle; });
  };

  const choose = (next: Partial<ProjectQuery>): void => {
    query = { ...query, ...next };
    show();
    const url = new URL(window.location.href);
    for (const [name, value] of [["q", query.search.trim()], ["type", query.kind], ["tech", query.tech]] as const) {
      if (value === "") url.searchParams.delete(name);
      else url.searchParams.set(name, value);
    }
    window.history.replaceState(window.history.state, "", url);
  };

  input.addEventListener("input", () => { choose({ search: input.value }); });
  for (const { element, facet, value } of chips) {
    // a second press on a chip lets go of it
    element.addEventListener("click", () => { choose({ [facet]: query[facet] === value ? "" : value }); });
  }
  clears.forEach((button) => {
    button.addEventListener("click", () => {
      input.value = "";
      choose({ search: "", kind: "", tech: "" });
      input.focus();
    });
  });

  const address = new URLSearchParams(window.location.search);
  input.value = address.get("q") ?? input.value;
  query = { search: input.value, kind: known("kind", address.get("type")), tech: known("tech", address.get("tech")) };
  show();
}
