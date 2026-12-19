// A number that counts up to its own value, in the page's digits: data-count holds the value,
// the text the finished form. Used by the stats headline (stats-headline.ts).

export function countUp(element: HTMLElement): void {
  const target = Number(element.dataset["count"]);
  // only a bare number counts: .journal-prints also carries data-count (its number of prints)
  if (!Number.isFinite(target) || target <= 0 || element.childElementCount > 0) return;
  const format = new Intl.NumberFormat(document.documentElement.lang === "" ? "en" : document.documentElement.lang);
  const final = element.textContent;
  const started = performance.now();
  const duration = Math.min(1600, 500 + target * 4);
  const tick = (now: number): void => {
    const t = Math.min(1, (now - started) / duration);
    const eased = 1 - (1 - t) ** 3;
    element.textContent = t < 1 ? format.format(Math.round(target * eased)) : final;
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
