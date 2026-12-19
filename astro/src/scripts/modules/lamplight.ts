// The lamplight under the torch cursor (styles/shared/cursor.css): one small glow that follows
// the pointer by transform alone, at most once a frame, so the page itself is never restyled or
// repainted as the mouse moves. It opens wider over a link. Mouse only. common-page.ts loads
// this on the first mouse move, so a page that is only read by touch never fetches it.

const LINKS = "a[href], button, summary, label[for], select, [role='button']";

export function lightLamp(): void {
  const lamp = document.createElement("div");
  lamp.className = "lamplight";
  lamp.setAttribute("aria-hidden", "true");
  document.body.append(lamp);
  let frame = 0;
  let x = 0;
  let y = 0;
  let near = false;
  const paint = (): void => {
    frame = 0;
    lamp.style.transform = `translate3d(${String(x)}px, ${String(y)}px, 0) scale(${near ? "1.45" : "1"})`;
  };
  document.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerType !== "mouse") return;
      x = event.clientX;
      y = event.clientY;
      near = event.target instanceof Element && event.target.closest(LINKS) !== null;
      lamp.classList.add("is-lit");
      if (frame === 0) frame = requestAnimationFrame(paint);
    },
    { passive: true },
  );
  // the light goes out when the pointer leaves the window
  document.documentElement.addEventListener("pointerleave", () => {
    lamp.classList.remove("is-lit");
  });
}
