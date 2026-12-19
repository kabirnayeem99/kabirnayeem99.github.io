import type { Lang } from "./locale-config.ts";

// Years written in each language's own digits (the content's own: Bengali, Arabic-Indic,
// Extended Arabic-Indic for Urdu), for the big year heads on the work page.

const DIGITS_LOCALE: Readonly<Record<Lang, string>> = {
  en: "en-GB",
  bn: "bn-BD",
  ar: "ar-u-nu-arab",
  ur: "ur-u-nu-arabext",
};


/** A whole number in the language's digits, never grouped: 2023 → "২০২৩". */
function localDigits(value: number, lang: Lang): string {
  return new Intl.NumberFormat(DIGITS_LOCALE[lang], { useGrouping: false }).format(value);
}

// Zeroes of the digit sets the content is written in.
const ZEROES = ["0", "০", "٠", "۰"].map((zero) => zero.codePointAt(0) ?? 0);

function toYear(run: string): number {
  let year = 0;
  for (const char of run) {
    const code = char.codePointAt(0) ?? 0;
    const zero = ZEROES.find((start) => code >= start && code <= start + 9) ?? code;
    year = year * 10 + (code - zero);
  }
  return year;
}

/**
 * The years of a job, from its date line ("Jun 2023 - Present · Remote" → "2023–",
 * "Oct 2022 - Sep 2023" → "2022–2023", "Mar 2023 - Jul 2023" → "2023"), in the language's
 * digits; undefined when the line names no year.
 */
export function yearSpan(meta: string | undefined, lang: Lang): string | undefined {
  if (meta === undefined) {
    return undefined;
  }
  const dates = meta.split("·")[0] ?? "";
  const years = (dates.match(/[0-9০-৯٠-٩۰-۹]{4}/gu) ?? []).map(toYear);
  const [first, last] = [years[0], years.at(-1)];
  if (first === undefined || last === undefined) {
    return undefined;
  }
  if (years.length === 1) {
    return dates.includes("-") ? `${localDigits(first, lang)}–` : localDigits(first, lang);
  }
  return first === last ? localDigits(first, lang) : `${localDigits(first, lang)}–${localDigits(last, lang)}`;
}
