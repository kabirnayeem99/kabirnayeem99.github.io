// Runs work once an element is about a screen away from coming into view: the stats widgets
// further down load their code and draw only then, which keeps the page's opening light.
export function whenNear(selector: string, run: () => void): void {
  const element = document.querySelector(selector);
  if (element === null) return;
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      run();
    },
    { rootMargin: "100% 0px" },
  );
  observer.observe(element);
}
