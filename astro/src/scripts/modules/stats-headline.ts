// The stats page's opening figures (342 books, 180 in Bangla, …) count up once as the page
// opens. They sit at the top, so reveal.ts, which only wakes what starts below the fold, leaves
// them alone. With reduced motion they simply show.
import { countUp } from "./count-up";

const LOCAL_DIGIT = /[০-৯٠-٩۰-۹]/gu;

/** The figure in Latin digits, whatever digits the page prints it in. */
function figure(text: string): number {
  const latin = text.replace(LOCAL_DIGIT, (digit) => {
    const code = digit.charCodeAt(0);
    return String(code - (code >= 0x09e6 ? 0x09e6 : code >= 0x06f0 ? 0x06f0 : 0x0660));
  });
  return Number(latin.replace(/\D/gu, ""));
}

function countAll(): void {
  for (const number of document.querySelectorAll<HTMLElement>(".stats-headline__number")) {
    // hold the finished width, so the sentence does not shuffle while the digits climb
    number.style.minInlineSize = `${String(number.getBoundingClientRect().width)}px`;
    number.dataset["count"] = String(figure(number.textContent));
    countUp(number);
  }
}

// measured in the page's own type, once it has loaded
if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) void document.fonts.ready.then(countAll);
