// Silent recordings that behave like GIFs: no player buttons, looping while on screen, paused
// when scrolled away. A click (or Space or Enter) pauses one, and it then stays paused until
// the next. With reduced motion or data saving nothing starts until it is clicked.
const connection: unknown = Reflect.get(navigator, "connection");
const savesData = typeof connection === "object" && connection !== null && Reflect.get(connection, "saveData") === true;
const waits = savesData || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Recordings the reader has stopped, or not yet started. */
const stopped = new WeakSet<Element>();

const play = (video: HTMLVideoElement): void => {
  // the browser may refuse (a power saving mode): then it waits for a click
  video.play().catch(() => undefined);
};

const observer = new IntersectionObserver(
  (entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!(target instanceof HTMLVideoElement)) continue;
      if (!isIntersecting) target.pause();
      else if (!stopped.has(target)) play(target);
    }
  },
  { threshold: 0.5 },
);

for (const video of document.querySelectorAll<HTMLVideoElement>("[data-play-in-view]")) {
  const toggle = (): void => {
    if (video.paused) {
      stopped.delete(video);
      play(video);
    } else {
      stopped.add(video);
      video.pause();
    }
  };
  if (waits) stopped.add(video);
  // on its frame: enlarged, the recording itself lets the mouse through (video-zoom.ts)
  (video.parentElement ?? video).addEventListener("click", toggle);
  video.addEventListener("keydown", (event) => {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    toggle();
  });
  observer.observe(video);
}
