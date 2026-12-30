// Mouse over a recording: it grows over the page, at its own size or as large as the window
// allows. Mouse off the place it came from, a scroll or Escape: it goes back. It is lifted as
// a popover, so no card cuts it off, and its frame holds its place, so nothing else moves.
const MARGIN = 16;
/** Long enough that a mouse only passing by, or a scrolling page, opens nothing. */
const REST_MS = 140;
const TIMING = { duration: 260, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" } as const;

const calm = window.matchMedia("(prefers-reduced-motion: reduce)");

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(value, high));

/** Where the enlarged recording goes: centred on its frame, kept inside the window. */
function enlarged(video: HTMLVideoElement, frame: DOMRect): DOMRect {
  const room = document.documentElement;
  const ratio = video.width / video.height;
  const width = Math.min(video.width, room.clientWidth - 2 * MARGIN, (room.clientHeight - 2 * MARGIN) * ratio);
  const height = width / ratio;
  return new DOMRect(
    clamp(frame.x + (frame.width - width) / 2, MARGIN, room.clientWidth - width - MARGIN),
    clamp(frame.y + (frame.height - height) / 2, MARGIN, room.clientHeight - height - MARGIN),
    width,
    height,
  );
}

function setUp(frame: HTMLElement, video: HTMLVideoElement): void {
  let timer = 0;
  let motion: Animation | undefined;

  /** Grows from its frame, or (backwards) shrinks into it. */
  const move = (direction: "normal" | "reverse"): Animation => {
    const from = frame.getBoundingClientRect();
    const to = new DOMRect(video.offsetLeft, video.offsetTop, video.offsetWidth, video.offsetHeight);
    const small = `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${from.width / to.width})`;
    return video.animate({ transform: [small, "none"] }, { ...TIMING, direction });
  };

  const putBack = (): void => {
    motion = undefined;
    video.removeAttribute("popover");
    video.removeAttribute("style");
  };

  const open = (): void => {
    if (video.hasAttribute("popover")) return;
    const box = frame.getBoundingClientRect();
    const to = enlarged(video, box);
    // hardly larger than it already is: not worth covering the page
    if (to.width < box.width * 1.15) return;
    video.popover = "manual";
    video.style.left = `${to.x}px`;
    video.style.top = `${to.y}px`;
    video.style.width = `${to.width}px`;
    video.style.height = `${to.height}px`;
    video.showPopover();
    if (!calm.matches) motion = move("normal");
  };

  const close = (): void => {
    window.clearTimeout(timer);
    if (!video.hasAttribute("popover")) return;
    if (calm.matches) {
      putBack();
      return;
    }
    // still growing: turn round where it is
    if (motion?.playState === "running") motion.reverse();
    else motion = move("reverse");
    motion.onfinish = putBack;
  };

  frame.addEventListener("pointerenter", (event) => {
    if (event.pointerType !== "mouse") return;
    window.clearTimeout(timer);
    // back before it had shrunk: grow again
    if (video.hasAttribute("popover") && motion?.playState === "running") {
      motion.onfinish = null;
      motion.reverse();
      return;
    }
    timer = window.setTimeout(open, REST_MS);
  });
  frame.addEventListener("pointerleave", close);
  window.addEventListener("scroll", close, { passive: true });
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") close();
  });
}

if ("popover" in HTMLElement.prototype) {
  for (const frame of document.querySelectorAll<HTMLElement>("[data-video-zoom]")) {
    const video = frame.querySelector("video");
    if (video !== null) setUp(frame, video);
  }
}
