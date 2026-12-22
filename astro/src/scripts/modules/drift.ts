// Parallax: as the page scrolls, the ornaments drift against it, each by its own amount and a
// little sideways, so the page moves like loose paper rather than one sheet. Each drift is an
// animation driven by the ornament's own passage through the screen (a view timeline), so the
// compositor moves it and no script runs while the page scrolls. (The watermark word does the
// same from CSS: watermark.css.) Only transform is touched, so layout never moves (base.css
// clips sideways overflow). With reduced motion, or without view timelines, nothing drifts.

// Text never drifts: a heading that slides would land on its own paragraph, and nor does what
// is set in a line of text (a company's stamp beside its title), nor a mark inside a drawing
// (moving one would paint the whole drawing again on every frame). Ornaments standing free in
// the margins swing wide; pictures and rules beside text only sway.
const FREE = [".desk-thing", ".desk-pen", ".sleeve-flower", ".footer-compass"].join(",");
// the island map moves whole, with its notes and labels, so a mark never slides off its place
const NEAR_TEXT = [".print", ".hand-rule", ".island-inset"].join(",");

/** How far an ornament may stray from its place, in pixels. */
const FREE_REACH = 90;
const NEAR_REACH = 12;

const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

if (!still && "ViewTimeline" in window) {
  const drifters = document.querySelectorAll<HTMLElement | SVGElement>(`${FREE},${NEAR_TEXT}`);
  for (const [index, element] of drifters.entries()) {
    const reach = element.matches(FREE) ? FREE_REACH : NEAR_REACH;
    // an uneven spread, the same on every visit: planned, not random
    const depth = 7 + ((index * 7) % 5) * 3;
    const side = (((index * 5) % 7) - 3) / 3;
    // in its place at the middle of the screen, furthest from it at the edges
    const y = `min(${String(reach)}px, ${String(depth / 2)}vh)`;
    const x = `${(side * 0.25).toFixed(3)} * ${y}`;
    element.animate(
      { transform: [`translate3d(calc(-1 * ${x}), calc(-1 * ${y}), 0)`, `translate3d(calc(${x}), ${y}, 0)`] },
      { timeline: new ViewTimeline({ subject: element }), fill: "both" },
    );
  }
}
