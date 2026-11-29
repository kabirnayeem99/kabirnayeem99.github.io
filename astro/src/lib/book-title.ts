// Goodreads titles carry asides in brackets: the series ("Lonesome Dove (Lonesome Dove, #1)"),
// an original-script title or an edition. Covers show the title alone; nested brackets go too,
// and a title that is nothing but brackets is left as it is.
const ASIDE = /\s*[([][^()[\]]*[)\]]/g;

export const displayTitle = (title: string): string => {
  let short = title;
  for (let previous = ""; previous !== short; ) {
    previous = short;
    short = short.replace(ASIDE, "");
  }
  short = short.replace(/\s{2,}/g, " ").trim();
  return short.length > 0 ? short : title.trim();
};
