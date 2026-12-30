/** The papers of src/styles/components/scraps.css, so that no two cards in a row are the same. */
const PAPERS = ["scrap", "scrap scrap--squared", "scrap scrap--news", "scrap scrap--kraft"] as const;

/** Papers for cards of words: brown paper, a ruled leaf, squared paper. */
const NOTES = ["scrap scrap--kraft", "scrap scrap--ruled", "scrap scrap--squared scrap--ruled"] as const;

export const notePaperOf = (index: number): string => NOTES[index % NOTES.length] ?? "scrap";

/** The classes for the card at `index` of a list. */
export const paperOf = (index: number): string => PAPERS[index % PAPERS.length] ?? "scrap";
