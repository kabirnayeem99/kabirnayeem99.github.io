// Things that arrive as you scroll: lines that draw themselves and blocks that settle in. Mark
// them in the markup and this does the rest, once each (numbers that count up: count-up.ts):
//   data-reveal         fades and settles in (motion.css)
//   data-draw           an SVG whose strokes draw in, like a pen moving
// Whatever is already on screen when the page opens is left alone, so nothing flashes. With
// reduced motion, or without scripts, everything simply shows finished.

const root = document.documentElement;
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A stroke's drawn length. A non-scaling stroke in a stretched SVG dashes in screen pixels, so
 * its length is measured on screen, by walking the path through the transform. */
function strokeLength(stroke: SVGGeometryElement): number {
  const length = stroke.getTotalLength();
  const matrix = stroke.getScreenCTM();
  if (getComputedStyle(stroke).vectorEffect !== "non-scaling-stroke" || matrix === null) return length;
  const steps = 48;
  let total = 0;
  let previous = stroke.getPointAtLength(0).matrixTransform(matrix);
  for (let i = 1; i <= steps; i++) {
    const point = stroke.getPointAtLength((length * i) / steps).matrixTransform(matrix);
    total += Math.hypot(point.x - previous.x, point.y - previous.y);
    previous = point;
  }
  return total;
}

function prepareDraw(svg: Element): void {
  for (const stroke of svg.querySelectorAll<SVGGeometryElement>("path, line, polyline, circle, ellipse, rect")) {
    stroke.style.setProperty("--len", String(Math.ceil(strokeLength(stroke)) + 2));
  }
}

function onScreen(element: Element): boolean {
  const box = element.getBoundingClientRect();
  return box.top < window.innerHeight && box.bottom > 0;
}

if (!reduced && "IntersectionObserver" in window) {
  const targets = [...document.querySelectorAll<HTMLElement>("[data-reveal], [data-draw]")];
  const later = targets.filter((element) => !onScreen(element));
  for (const element of later) {
    if (element.hasAttribute("data-draw")) prepareDraw(element);
    element.classList.add("is-waiting");
  }
  root.classList.add("motion");
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting || !(entry.target instanceof HTMLElement || entry.target instanceof SVGElement))
          continue;
        const element = entry.target;
        observer.unobserve(element);
        element.classList.remove("is-waiting");
      }
    },
    { rootMargin: "0px 0px -12% 0px" },
  );
  for (const element of later) observer.observe(element);
}
