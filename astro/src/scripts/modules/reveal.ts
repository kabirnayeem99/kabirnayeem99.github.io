// Things that arrive as you scroll: mark them data-reveal and they fade and settle in on a
// spring, once each (motion.css; numbers that count up: count-up.ts).
// Whatever is already on screen when the page opens is left alone, so nothing flashes. With
// reduced motion, or without scripts, everything simply shows finished.

const root = document.documentElement;
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

if (!reduced && "IntersectionObserver" in window) {
  root.classList.add("motion");
  // The observer's first report says where everything is, once the browser has laid the page
  // out for itself: asking sooner would force a layout while the page is still opening.
  const met = new WeakSet<Element>();
  const observer = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting, boundingClientRect: box } of entries) {
        const first = !met.has(target);
        met.add(target);
        const onScreen = first && box.top < window.innerHeight && box.bottom > 0;
        if (isIntersecting || onScreen) {
          observer.unobserve(target);
          target.classList.remove("is-waiting");
        } else if (first) {
          target.classList.add("is-waiting");
        }
      }
    },
    { rootMargin: "0px 0px -12% 0px" },
  );
  for (const element of document.querySelectorAll("[data-reveal]")) observer.observe(element);
}
