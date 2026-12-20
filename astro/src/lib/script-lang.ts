// Guess the language of a short mixed-script string (a book title) from its letters, so it
// can carry a lang attribute (for screen readers and line-breaking; one font covers every
// script). It only matters for the Arabic block, which Urdu shares.

export type ScriptLang = "ur" | "ar" | "bn";

// Letters Urdu uses and Arabic does not: ٹ ڈ ڑ ں ھ ہ ۂ ۃ ے ۓ
const URDU_ONLY = /[ٹڈڑںھہ-ۃےۓ]/;
const ARABIC_BLOCK = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const BENGALI_BLOCK = /[\u0980-\u09FF]/;

export function scriptLang(text: string | undefined | null): ScriptLang | undefined {
  if (typeof text !== "string" || text.length === 0) {
    return undefined;
  }
  if (URDU_ONLY.test(text)) {
    return "ur";
  }
  if (ARABIC_BLOCK.test(text)) {
    return "ar";
  }
  if (BENGALI_BLOCK.test(text)) {
    return "bn";
  }
  return undefined;
}

/** Sets or clears `lang` on an element from its text. */
export function applyScriptLang(el: HTMLElement, text: string): void {
  const lang = scriptLang(text);
  if (lang === undefined) {
    el.removeAttribute("lang");
  } else {
    el.lang = lang;
  }
}

// Right-to-left blocks: Hebrew, Arabic, Syriac, Thaana, NKo and the Arabic presentation forms.
const RTL_LETTER = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/u;

/**
 * The direction dir="auto" would give the text (its first letter decides), worked out at build
 * time: "rtl", or undefined where it comes out left to right, the page's own direction.
 */
export function rtlDir(text: string): "rtl" | undefined {
  const first = /\p{L}/u.exec(text)?.[0];
  return first !== undefined && RTL_LETTER.test(first) ? "rtl" : undefined;
}
