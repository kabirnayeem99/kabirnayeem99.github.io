// Things that arrive as you scroll: mark them data-reveal and they fade and settle in on a
// spring, once each (motion.css; numbers that count up: count-up.ts).
// Whatever is already on screen when the page opens is left alone, so nothing flashes. With
// reduced motion, or without scripts, everything simply shows finished.

const root = document.documentElement;
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function onScreen(element: Element): boolean {
  const box = element.getBoundingClientRect();
  return box.top < window.innerHeight && box.bottom > 0;
}

if (!reduced && "IntersectionObserver" in window) {
  const targets = [...document.querySelectorAll<HTMLElement>("[data-reveal]")];
  const later = targets.filter((element) => !onScreen(element));
  for (const element of later) element.classList.add("is-waiting");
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
