// Parallax with physics: as the page scrolls, the ornaments drift hard against it, each on a
// spring of its own and each a little sideways, so the page moves like loose paper rather than
// one sheet. A fast scroll nudges them; when scrolling stops they settle differently: one
// eases a touch past and back, one trails in slowly, one snaps into place, one glides. (The
// watermark word drifts on the compositor instead: watermark.css.) Only transform is touched,
// so layout never moves (base.css clips sideways overflow); with reduced motion nothing runs.

interface Feel {
  /** Spring stiffness: how hard it pulls toward where it should be. */
  readonly k: number;
  /** Damping: low overshoots and bounces, high glides in without passing. */
  readonly c: number;
  /** How much of a sudden scroll it takes as a fling. */
  readonly kick: number;
}

// Damping sits at or near critical (c = 2√k): each one arrives in its own time and way, with
// at most a slight overshoot, never a bounce.
const FEELS: readonly Feel[] = [
  { k: 120, c: 19, kick: 0.15 }, // soft: a touch past the mark, then back
  { k: 30, c: 11, kick: 0.08 }, // eases in: trails far behind, then arrives
  { k: 300, c: 35, kick: 0.05 }, // fast out: snaps straight there
  { k: 70, c: 15, kick: 0.12 }, // glides: slow, no overshoot
];

// Text never drifts: a heading that slides would land on its own paragraph, and nor does what
// is set in a line of text (a company's stamp beside its title). Ornaments standing free in the
// margins swing wide; pictures and rules beside text only sway.
const FREE = [".desk-thing", ".desk-pen", ".sleeve-flower", ".atlas-compass", ".footer-compass"].join(",");
// the island map moves whole, with its notes and labels, so a mark never slides off its place
const NEAR_TEXT = [".print", ".hand-rule", ".island-inset"].join(",");
const SELECTOR = `${FREE},${NEAR_TEXT}`;

/** How far an ornament may stray from its place, in pixels. */
const FREE_REACH = 90;
const NEAR_REACH = 12;

interface Drifter {
  readonly element: HTMLElement | SVGElement;
  readonly feel: Feel;
  /** How far it drifts per pixel it sits from the middle of the screen. */
  readonly depth: number;
  /** Which way, and how much, it wanders sideways as it drifts: -1 to 1. */
  readonly side: number;
  /** How far it may stray, in pixels. */
  readonly reach: number;
  y: number;
  v: number;
}

const stillPage = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (value: number, reach: number): number => Math.max(-reach, Math.min(reach, value));

if (!stillPage) {
  const bodies: Drifter[] = [...document.querySelectorAll<HTMLElement | SVGElement>(SELECTOR)].map(
    (element, index) => ({
      element,
      feel: FEELS[index % FEELS.length] ?? { k: 120, c: 19, kick: 0.15 },
      // an uneven spread, the same on every visit: planned, not random
      depth: 0.07 + ((index * 7) % 5) * 0.03,
      side: (((index * 5) % 7) - 3) / 3,
      reach: element.matches(FREE) ? FREE_REACH : NEAR_REACH,
      y: 0,
      v: 0,
    }),
  );
  // Where each one sits on the page without its drift (the middle of its box, from the top of
  // the document), read in one batch and only when the page changes size; every frame after is
  // arithmetic on scrollY, so the loop never makes the browser lay the page out.
  const homes = new Map<Drifter, number>();
  let viewHeight = window.innerHeight;
  const measure = (): void => {
    viewHeight = window.innerHeight;
    const scroll = window.scrollY;
    for (const body of bodies) {
      const box = body.element.getBoundingClientRect();
      homes.set(body, box.top + scroll - body.y + box.height / 2);
    }
  };
  let frame = 0;
  let last = 0;
  let lastScroll = window.scrollY;

  const targetOf = (body: Drifter, scroll: number): number | null => {
    const home = homes.get(body);
    if (home === undefined) return null;
    const offset = home - scroll - viewHeight / 2;
    // well off screen: leave it be
    if (Math.abs(offset) > viewHeight + 300) return null;
    return clamp(-offset * body.depth, body.reach);
  };

  const step = (now: number): void => {
    // the first measure waits for a frame, so it shares that frame's layout instead of forcing one
    if (homes.size === 0) measure();
    // the first frame after a rest has no previous one: take a 60 Hz step
    const dt = last === 0 ? 0.016 : Math.min(0.032, (now - last) / 1000);
    last = now;
    const scroll = window.scrollY;
    const scrolled = scroll - lastScroll;
    lastScroll = scroll;
    let moving = false;
    for (const body of bodies) {
      const target = targetOf(body, scroll);
      if (target === null) continue;
      const force = body.feel.k * (target - body.y) - body.feel.c * body.v;
      // a fast scroll throws it the other way, as if it lagged behind the page
      body.v += force * dt - clamp(scrolled, 120) * body.feel.kick * (body.reach / FREE_REACH);
      body.y = clamp(body.y + body.v * dt, body.reach * 1.4);
      if (Math.abs(body.v) > 0.02 || Math.abs(target - body.y) > 0.05) moving = true;
      const y = Math.round(body.y * 10) / 10;
      const x = Math.round(clamp(body.y * body.side * 0.3, body.reach / 4) * 10) / 10;
      body.element.style.transform = `translate3d(${String(x)}px, ${String(y)}px, 0)`;
    }
    frame = moving ? requestAnimationFrame(step) : 0;
    if (!moving) last = 0;
  };

  const wake = (): void => {
    if (frame === 0) frame = requestAnimationFrame(step);
  };
  const remeasure = (): void => {
    measure();
    wake();
  };
  if (bodies.length > 0) {
    window.addEventListener("scroll", wake, { passive: true });
    // the page grows as images and late content arrive, and fonts change line lengths
    new ResizeObserver(remeasure).observe(document.body);
    void document.fonts.ready.then(remeasure);
    wake();
  }
}
