// A road through the page, as on a map: a dotted pencil line that runs down one margin beside
// the text, and at a break between blocks (the white space between entries or chapters)
// bends and crosses the page in a gentle S to the other margin, then later crosses back to
// the next stop. It never runs over text, only under pictures at most: a background thing.
// It is laid out from where the stops and the content really sit, and again whenever the page
// changes size. A small ring rides it, following the reader a little below the middle of the
// screen and easing after them; the road behind it is inked in, and each stop it reaches
// fills in with a small spring. Projects links its year rings (route-road.css).

type Point = readonly [number, number];

interface Road {
  /** The element the road is drawn in; its stops are found inside it. */
  readonly route: string;
  readonly stops: string;
}

const ROADS: readonly Road[] = [{ route: ".project-route", stops: ":scope > .route-stop" }];

const NS = "http://www.w3.org/2000/svg";
/** Spacing of the samples used to find where on the road the reader is, in pixels of road. */
const SAMPLE = 6;
const instant = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Pictures a reader looks at; text is found node by node. */
const PICTURES = "img, video, canvas, figure, pre, .print";
/** Room kept clear around the content, in pixels. */
const CLEAR = 14;
/** The least white space the road will cross through, in pixels. */
const ROOM = 40;

interface Gap {
  readonly top: number;
  readonly bottom: number;
}

/**
 * The white space between blocks of content: heights where no text or picture is set
 * anywhere across the page, measured from what is really drawn (every text node, every
 * picture), and how far across the content reaches.
 */
function gapsIn(
  route: HTMLElement,
  origin: DOMRect,
  road: SVGSVGElement,
): { gaps: Gap[]; left: number; right: number } {
  const boxes: DOMRect[] = [];
  const range = document.createRange();
  const walker = document.createTreeWalker(route, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if ((node.textContent ?? "").trim() === "" || road.contains(node)) continue;
    range.selectNodeContents(node);
    boxes.push(range.getBoundingClientRect());
  }
  for (const picture of route.querySelectorAll(PICTURES)) boxes.push(picture.getBoundingClientRect());
  const shown = boxes.filter((box) => box.width > 0 && box.height > 0 && box.right > 0 && box.left < window.innerWidth);
  const spans = shown
    .map((box) => ({ top: box.top - origin.top - CLEAR, bottom: box.bottom - origin.top + CLEAR }))
    .sort((one, two) => one.top - two.top);
  const gaps: Gap[] = [];
  let reach = -Infinity;
  for (const span of spans) {
    if (span.top - reach >= ROOM) gaps.push({ top: reach, bottom: span.top });
    reach = Math.max(reach, span.bottom);
  }
  return {
    gaps,
    left: Math.min(...shown.map((box) => box.left - origin.left)),
    right: Math.max(...shown.map((box) => box.right - origin.left)),
  };
}

/** A smooth road: straight down the margins, an S across each chosen gap. */
function switchback(from: Point, to: Point, gaps: readonly Gap[], farX: number): string {
  const f = (value: number): string => value.toFixed(1);
  const nearX = from[0];
  const inside = gaps.filter((gap) => gap.top > from[1] + 30 && gap.bottom < to[1] - 30);
  // back through the last break before the stop, so the road arrives from its own margin;
  // out through the widest break before that
  const back = inside.at(-1);
  const out = inside
    .filter((gap) => back !== undefined && gap.bottom < back.top - 60)
    .reduce<Gap | undefined>(
      (best, gap) => (best === undefined || gap.bottom - gap.top > best.bottom - best.top ? gap : best),
      undefined,
    );
  if (out === undefined || back === undefined) return `L${f(to[0])} ${f(to[1])}`;
  const cross = (gap: Gap, x0: number, x1: number): string => {
    const y0 = gap.top + 4;
    const y1 = gap.bottom - 4;
    const pull = (y1 - y0) * 0.9 + Math.abs(x1 - x0) * 0.04;
    return `L${f(x0)} ${f(y0)}C${f(x0)} ${f(y0 + pull)} ${f(x1)} ${f(y1 - pull)} ${f(x1)} ${f(y1)}`;
  };
  return `${cross(out, nearX, farX)}${cross(back, farX, nearX)}L${f(to[0])} ${f(to[1])}`;
}

interface Stop {
  /** What takes the "passed" class: the stop itself, or its own mark. */
  readonly element: Element;
  readonly at: Point;
}

/**
 * The middle of a stop's mark (its pin, its ring, or the stop itself), from the road's
 * top-left corner. Read from layout, not from where an animation or drift has it right now,
 * so the road always meets the mark. A hidden mark has no place, and is left out.
 */
function stopOf(stop: Element, origin: DOMRect): Stop | undefined {
  const pin = stop.querySelector(".route-stop-mark");
  const own = stop instanceof SVGElement;
  const mark = pin ?? stop;
  const style = pin !== null || own ? getComputedStyle(mark) : getComputedStyle(stop, "::after");
  const holder = pin !== null || own ? mark.parentElement : stop;
  const left = Number.parseFloat(style.left);
  const top = Number.parseFloat(style.top);
  if (holder === null || style.display === "none" || Number.isNaN(left) || Number.isNaN(top)) return undefined;
  const box = holder.getBoundingClientRect();
  return {
    element: stop,
    // a pin is met at its head, so the road never runs through it
    at: [
      box.left - origin.left + left + Number.parseFloat(style.width) / 2,
      box.top - origin.top + top + (pin === null ? Number.parseFloat(style.height) / 2 : 1),
    ],
  };
}

function lay(route: HTMLElement, stopsSelector: string): void {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", "route-road");
  svg.setAttribute("aria-hidden", "true");
  const layer = (name: string): SVGPathElement => {
    const path = document.createElementNS(NS, "path");
    path.setAttribute("class", name);
    return path;
  };
  // the dotted road, the stretch already travelled, and the traveller
  const road = layer("route-road-way");
  const trail = layer("route-road-trail");
  const traveller = document.createElementNS(NS, "circle");
  traveller.setAttribute("class", "route-road-traveller");
  traveller.setAttribute("r", "4.5");
  svg.append(road, trail, traveller);
  route.prepend(svg);

  let samples: number[] = [];
  let stops: Stop[] = [];
  /** How far along the road each stop sits. */
  let stopsAlong: number[] = [];
  let total = 0;
  let at = 0;
  let goal = 0;
  let frame = 0;
  // Where the route starts on the page and how tall the window is, measured only when
  // something resizes: a scroll then reads nothing from layout. (Reading the route's box on
  // every scroll, just after a frame restyled the trail, made the browser lay the page out
  // again for each scroll event.)
  let routeTop = 0;
  let viewHeight = window.innerHeight;
  const place = (): void => {
    routeTop = route.getBoundingClientRect().top + window.scrollY;
    viewHeight = window.innerHeight;
  };

  const draw = (): void => {
    at = instant ? goal : at + (goal - at) * 0.1;
    if (Math.abs(goal - at) < 0.5) at = goal;
    const point = road.getPointAtLength(at);
    traveller.setAttribute("cx", point.x.toFixed(1));
    traveller.setAttribute("cy", point.y.toFixed(1));
    // at the road's end the traveller has arrived: the last stop takes over
    traveller.style.opacity = at >= total - 2 ? "0" : "";
    trail.style.strokeDasharray = `${at.toFixed(1)} ${total.toFixed(1)}`;
    // a stop the traveller has reached fills in, with a small spring (route-road.css)
    stops.forEach((stop, index) => {
      const passed = at >= Math.max(stopsAlong[index] ?? total, 8);
      // touched only when it changes, so a frame restyles nothing it need not
      if (stop.element.classList.contains("is-passed") !== passed) stop.element.classList.toggle("is-passed", passed);
    });
    frame = at === goal ? 0 : requestAnimationFrame(draw);
  };

  const follow = (): void => {
    if (total === 0) return;
    // the first time the road reaches the reader's depth is where the traveller should be
    const depth = viewHeight * 0.55 - (routeTop - window.scrollY);
    const index = samples.findIndex((y) => y >= depth);
    goal = Math.min(total, (index === -1 ? samples.length - 1 : index) * SAMPLE);
    if (frame === 0) frame = requestAnimationFrame(draw);
  };

  const build = (): void => {
    const origin = route.getBoundingClientRect();
    place();
    stops = [...route.querySelectorAll(stopsSelector)]
      .map((stop) => stopOf(stop, origin))
      .filter((stop): stop is Stop => stop !== undefined);
    const marks = stops.map((stop) => stop.at);
    total = 0;
    svg.style.display = marks.length < 2 ? "none" : "";
    if (marks.length < 2) return;
    svg.setAttribute("viewBox", `0 0 ${route.clientWidth} ${route.clientHeight}`);
    // sized in pixels: a page's own rules for its pictures (a largest width) must not scale it
    svg.style.width = `${route.clientWidth}px`;
    svg.style.height = `${route.clientHeight}px`;
    const { gaps, left, right } = gapsIn(route, origin, svg);
    // the far margin mirrors the near one across the content, kept inside the window
    const nearX = marks[0]?.[0] ?? 0;
    const mirrored = nearX < left ? right + (left - nearX) : left - (nearX - right);
    const farX = Math.min(window.innerWidth - origin.left - 16, Math.max(16 - origin.left, mirrored));
    let d = "";
    marks.forEach((mark, index) => {
      const next = marks[index + 1];
      d += index === 0 ? `M${mark[0].toFixed(1)} ${mark[1].toFixed(1)}` : "";
      if (next !== undefined) d += switchback(mark, next, gaps, farX);
    });
    road.setAttribute("d", d);
    trail.setAttribute("d", d);
    total = road.getTotalLength();
    samples = [];
    const xs: number[] = [];
    for (let length = 0; length <= total; length += SAMPLE) {
      const point = road.getPointAtLength(length);
      samples.push(point.y);
      xs.push(point.x);
    }
    // each stop sits where the road comes nearest to it
    stopsAlong = marks.map(([x, y]) => {
      let best = 0;
      let nearest = Infinity;
      samples.forEach((sampleY, index) => {
        const distance = Math.hypot((xs[index] ?? 0) - x, sampleY - y);
        if (distance < nearest) [best, nearest] = [index, distance];
      });
      return best * SAMPLE;
    });
    at = Math.min(at, total);
    follow();
  };

  new ResizeObserver(build).observe(route);
  // content above the route (pictures, fonts) moves it without resizing it
  new ResizeObserver(() => {
    place();
    follow();
  }).observe(document.body);
  window.addEventListener("scroll", follow, { passive: true });
}

for (const { route, stops } of ROADS) {
  const element = document.querySelector<HTMLElement>(route);
  if (element !== null) lay(element, stops);
}

export {};
