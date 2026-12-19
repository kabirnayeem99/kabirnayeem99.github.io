// Parallax with physics: as the page scrolls, the ornaments drift a little against it, each on
// a spring of its own, so when scrolling stops they settle differently: one overshoots and
// sways back, one trails in slowly, one snaps into place, one bounces. The watermark word
// drifts too (--drift on the root, watermark.css). Only transform is touched, so layout never
// moves; with reduced motion nothing runs.

interface Feel {
  /** Spring stiffness: how hard it pulls toward where it should be. */
  readonly k: number;
  /** Damping: low overshoots and bounces, high glides in without passing. */
  readonly c: number;
}

const FEELS: readonly Feel[] = [
  { k: 170, c: 12 }, // springy: passes the mark and sways back
  { k: 38, c: 12.5 }, // eases in: trails behind, then arrives
  { k: 420, c: 41 }, // fast out: snaps straight there
  { k: 260, c: 7 }, // bouncy: lands, rebounds, lands again
];

const SELECTOR = [
  ".print",
  ".journal-stamp",
  ".desk-thing",
  ".desk-pen",
  ".sleeve-flower",
  ".atlas-compass",
  ".footer-compass",
  ".island-map",
  ".hand-rule",
  ".chapter-head",
].join(",");

interface Drifter {
  readonly element: HTMLElement | SVGElement;
  readonly feel: Feel;
  /** How far it drifts per pixel it sits from the middle of the screen. */
  readonly depth: number;
  y: number;
  v: number;
}

const stillPage = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

if (!stillPage) {
  const bodies: Drifter[] = [...document.querySelectorAll<HTMLElement | SVGElement>(SELECTOR)].map((element, index) => ({
    element,
    feel: FEELS[index % FEELS.length] ?? { k: 170, c: 12 },
    depth: 0.035 + (index % 3) * 0.02,
    y: 0,
    v: 0,
  }));
  const root = document.documentElement;
  const page: Drifter = { element: root, feel: { k: 60, c: 11 }, depth: 0.05, y: 0, v: 0 };
  let frame = 0;
  let last = 0;

  const targetOf = (body: Drifter): number => {
    if (body === page) return -Math.min(window.scrollY * body.depth, 60);
    const box = body.element.getBoundingClientRect();
    if (box.bottom < -200 || box.top > window.innerHeight + 200) return body.y;
    // where it sits without its drift: the measured box already includes it
    const offset = box.top - body.y + box.height / 2 - window.innerHeight / 2;
    return Math.max(-28, Math.min(28, -offset * body.depth));
  };

  const step = (now: number): void => {
    // the first frame after a rest has no previous one: take a 60 Hz step
    const dt = last === 0 ? 0.016 : Math.min(0.032, (now - last) / 1000);
    last = now;
    let moving = false;
    for (const body of [page, ...bodies]) {
      const target = targetOf(body);
      const force = body.feel.k * (target - body.y) - body.feel.c * body.v;
      body.v += force * dt;
      body.y += body.v * dt;
      if (Math.abs(body.v) > 0.02 || Math.abs(target - body.y) > 0.05) moving = true;
      const y = Math.round(body.y * 10) / 10;
      if (body === page) root.style.setProperty("--drift", `${y}px`);
      else body.element.style.transform = `translate3d(0, ${y}px, 0)`;
    }
    frame = moving ? requestAnimationFrame(step) : 0;
    if (!moving) last = 0;
  };

  const wake = (): void => {
    if (frame === 0) frame = requestAnimationFrame(step);
  };
  window.addEventListener("scroll", wake, { passive: true });
  window.addEventListener("resize", wake, { passive: true });
  wake();
}
