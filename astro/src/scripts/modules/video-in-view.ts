// Silent recordings that behave like GIFs: no player buttons, looping while on screen, paused
// when scrolled away. A click (or Space or Enter) pauses one, and it then stays paused until
// the next. While the page scrolls they hold still: decoding them takes the frames a smooth
// scroll needs. With reduced motion or data saving nothing starts until it is clicked.
// The files are 60 frames a second (the extra ones are repeats): Chrome slows the whole page to
// 30 while two or more slower recordings play.
const connection: unknown = Reflect.get(navigator, "connection");
const savesData = typeof connection === "object" && connection !== null && Reflect.get(connection, "saveData") === true;
const waits = savesData || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Recordings the reader has stopped, or not yet started. */
const stopped = new WeakSet<Element>();

/** Recordings on screen now. */
const inView = new Set<HTMLVideoElement>();
/** Set while the page scrolls, and for a moment after. */
let resting: number | undefined;
/** How long the page must be still before they go on, in ms. */
const REST = 140;

const play = (video: HTMLVideoElement): void => {
  // the browser may refuse (a power saving mode): then it waits for a click
  video.play().catch(() => undefined);
};

const observer = new IntersectionObserver(
  (entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!(target instanceof HTMLVideoElement)) continue;
      if (isIntersecting) {
        inView.add(target);
        if (resting === undefined && !stopped.has(target)) play(target);
      } else {
        inView.delete(target);
        target.pause();
      }
    }
  },
  { threshold: 0.5 },
);

window.addEventListener(
  "scroll",
  () => {
    if (inView.size === 0 && resting === undefined) return;
    if (resting === undefined) for (const video of inView) video.pause();
    window.clearTimeout(resting);
    resting = window.setTimeout(() => {
      resting = undefined;
      for (const video of inView) if (!stopped.has(video)) play(video);
    }, REST);
  },
  { passive: true },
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
