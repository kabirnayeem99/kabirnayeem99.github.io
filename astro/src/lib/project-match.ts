// Which projects the search box and the filter chips leave on the page.

export interface ProjectFacts {
  readonly kind: string;
  readonly tech: readonly string[];
  /** Everything the search looks through, already passed through searchable(). */
  readonly text: string;
}

export interface ProjectQuery {
  readonly search: string;
  /** A group id, or "" for every kind. */
  readonly kind: string;
  /** A tag, or "" for any. */
  readonly tech: string;
}

/** Text as the search compares it: no case, Arabic vowel marks or Latin accents. */
export function searchable(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]|[\u064b-\u065f]|\u0640|\u0670/gu, "")
    .toLowerCase()
    .replace(/\s+/gu, " ")
    .trim();
}

/** Every word typed must be found somewhere, in any order. */
export function matchesProject(project: ProjectFacts, query: ProjectQuery): boolean {
  return (
    (query.kind === "" || project.kind === query.kind) &&
    (query.tech === "" || project.tech.includes(query.tech)) &&
    searchable(query.search)
      .split(" ")
      .every((word) => project.text.includes(word))
  );
}
