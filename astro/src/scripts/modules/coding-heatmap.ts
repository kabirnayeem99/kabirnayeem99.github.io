import { statsLabel } from "./stats-labels";
import { addUtcDays, dateKey, formatDate, formatNumber, pageLang } from "./stats-utils";
import { READ_DATE_LOCALE } from "../../lib/notebook";
import { personPortfolioSnapshots } from "./stats-snapshots";

/**
 * GitHub contributions and WakaTime hours, one strip each on the same weeks, drawn on two
 * canvases (two elements, not seven hundred): a year picker above, and a day card that names
 * the same day in both strips under the pointer or the arrow keys.
 */

type Period = "recent" | number;
type ByDate = Readonly<Record<string, number>>;

interface Strip {
  readonly canvas: HTMLCanvasElement;
  readonly byDate: () => ByDate;
  readonly color: string;
  readonly total: HTMLElement;
}

interface Frame {
  readonly start: Date;
  readonly first: Date;
  readonly last: Date;
  readonly weeks: number;
}

const DAY_MS = 86_400_000;
const GAP = 3;
// Ink for an empty day, then four steps up to the busiest day of the period.
const ALPHA = [0.07, 0.24, 0.45, 0.68, 0.92] as const;

// A custom property's colour, or plain ink while the stylesheet is still on its way.
const inkOf = (style: CSSStyleDeclaration, name: string): string => {
  const value = style.getPropertyValue(name).trim();
  return value === "" ? "#222" : value;
};

const fromDaily = (from: string, values: readonly number[]): Record<string, number> => {
  const start = new Date(`${from}T00:00:00Z`);
  const byDate: Record<string, number> = {};
  values.forEach((value, index) => {
    if (value > 0) {
      byDate[dateKey(addUtcDays(start, index))] = value;
    }
  });
  return byDate;
};

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.className = className;
  return node;
};

// Four steps by the square root of the share of the busiest day, so one spike doesn't wash out the rest.
const level = (value: number, max: number): number =>
  value <= 0 || max <= 0 ? 0 : Math.min(4, Math.max(1, Math.ceil(4 * Math.sqrt(value / max))));

export interface CodingHeatmap {
  readonly update: (github: ByDate, today: Date) => void;
}

export function mountCodingHeatmap(wrap: HTMLElement, scroll: HTMLElement, host: HTMLElement): CodingHeatmap {
  const wakatime = fromDaily(personPortfolioSnapshots.wakatime.daily.from, personPortfolioSnapshots.wakatime.daily.hours);
  const lang = pageLang();
  const hoursFormat = new Intl.NumberFormat(READ_DATE_LOCALE[lang], { maximumFractionDigits: 1, numberingSystem: "latn" });
  const hoursText = (value: number): string => `${hoursFormat.format(value)} ${statsLabel("hours", "hrs")}`;
  const githubLabel = statsLabel("contributions_row", "GitHub contributions");
  const timeLabel = statsLabel("time_key", "Time coding");

  let github: ByDate = {};
  let today = new Date();
  let period: Period = "recent";
  let frame: Frame | null = null;
  let cell = 10;
  let hover = -1;
  let drawId = 0;

  // The year buttons and the key with each strip's total sit above the strips; the day card floats.
  const years = make("div", "heat-years");
  const key = make("div", "heat-key");
  const tip = make("div", "heat-tip");
  tip.hidden = true;
  tip.setAttribute("aria-live", "polite");
  wrap.prepend(years, key);
  wrap.appendChild(tip);

  const keyItem = (mark: string, label: string): HTMLElement => {
    const item = make("span", "heat-key-item");
    item.dataset["mark"] = mark;
    const name = make("span", "heat-key-name");
    name.textContent = label;
    const total = make("b", "heat-key-total");
    item.append(name, total);
    key.appendChild(item);
    return total;
  };

  const months = make("div", "github-heatmap-months");
  months.setAttribute("aria-hidden", "true");
  scroll.insertBefore(months, host);

  const strip = (mark: string, label: string, byDate: () => ByDate, color: string): Strip => {
    const canvas = make("canvas", `heat-canvas heat-canvas--${mark}`);
    canvas.setAttribute("role", "img");
    host.appendChild(canvas);
    return { canvas, byDate, color, total: keyItem(mark, label) };
  };
  const strips = [
    strip("commit", githubLabel, () => github, "--text"),
    strip("clock", timeLabel, () => wakatime, "--accent"),
  ] as const;

  const frameFor = (chosen: Period): Frame => {
    const last = chosen === "recent" ? today : new Date(Math.min(Date.UTC(chosen, 11, 31), today.getTime()));
    const first = chosen === "recent" ? addUtcDays(today, -364) : new Date(Date.UTC(chosen, 0, 1));
    const start = addUtcDays(first, -first.getUTCDay());
    const weeks = Math.floor((last.getTime() - start.getTime()) / DAY_MS / 7) + 1;
    return { start, first, last, weeks };
  };

  const dayAt = (index: number): Date | null => {
    if (!frame || index < 0) {
      return null;
    }
    const date = addUtcDays(frame.start, index);
    return date < frame.first || date > frame.last ? null : date;
  };

  const sumOf = (byDate: ByDate): number => {
    let total = 0;
    const days = frame ? frame.weeks * 7 : 0;
    for (let index = 0; index < days; index += 1) {
      const date = dayAt(index);
      total += date ? (byDate[dateKey(date)] ?? 0) : 0;
    }
    return total;
  };

  const periodName = (): string => (period === "recent" ? statsLabel("past_year", "Past year") : String(period));

  const draw = (): void => {
    drawId = 0;
    if (!frame) {
      return;
    }
    const ink = getComputedStyle(wrap);
    const step = cell + GAP;
    const width = frame.weeks * step - GAP;
    const height = 7 * step - GAP;
    const ratio = Math.min(2, Math.max(1, window.devicePixelRatio));
    for (const { canvas, byDate, color } of strips) {
      const values = byDate();
      if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
      }
      const context = canvas.getContext("2d");
      if (!context) {
        continue;
      }
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      let max = 0;
      for (let index = 0; index < frame.weeks * 7; index += 1) {
        const date = dayAt(index);
        max = Math.max(max, date ? (values[dateKey(date)] ?? 0) : 0);
      }
      context.fillStyle = inkOf(ink, color);
      for (let index = 0; index < frame.weeks * 7; index += 1) {
        const date = dayAt(index);
        if (!date) {
          continue;
        }
        context.globalAlpha = ALPHA[level(values[dateKey(date)] ?? 0, max)] ?? ALPHA[0];
        context.beginPath();
        context.roundRect(Math.floor(index / 7) * step, (index % 7) * step, cell, cell, 2);
        context.fill();
      }
      if (dayAt(hover)) {
        context.globalAlpha = 1;
        context.strokeStyle = inkOf(ink, "--text");
        context.lineWidth = 1.5;
        context.strokeRect(Math.floor(hover / 7) * step - 1, (hover % 7) * step - 1, cell + 2, cell + 2);
      }
    }
  };

  // Drawn once a frame at most, however fast the pointer moves.
  const schedule = (): void => {
    if (drawId === 0) {
      drawId = window.requestAnimationFrame(draw);
    }
  };

  const showTip = (anchor: HTMLCanvasElement): void => {
    const date = dayAt(hover);
    if (!date) {
      tip.hidden = true;
      return;
    }
    const day = dateKey(date);
    tip.replaceChildren();
    const when = make("span", "heat-tip-date");
    when.textContent = formatDate(date);
    const line = (mark: string, label: string, value: string): HTMLElement => {
      const row = make("span", "heat-tip-row");
      row.dataset["mark"] = mark;
      const figure = make("b", "heat-tip-value");
      figure.textContent = value;
      const name = make("span", "heat-tip-label");
      name.textContent = label;
      row.append(figure, name);
      return row;
    };
    tip.append(
      when,
      line("commit", githubLabel, formatNumber(github[day] ?? 0)),
      line("clock", timeLabel, hoursText(wakatime[day] ?? 0)),
    );
    tip.hidden = false;
    const step = cell + GAP;
    const box = wrap.getBoundingClientRect();
    const at = anchor.getBoundingClientRect();
    const x = at.left - box.left + Math.floor(hover / 7) * step + cell / 2;
    const half = tip.offsetWidth / 2;
    tip.style.left = `${Math.max(half, Math.min(box.width - half, x))}px`;
    // Above both strips, so the day stays marked in each.
    tip.style.top = `${strips[0].canvas.getBoundingClientRect().top - box.top - 8}px`;
  };

  const point = (event: PointerEvent): void => {
    const canvas = event.currentTarget;
    if (!(canvas instanceof HTMLCanvasElement)) {
      return;
    }
    const step = cell + GAP;
    const index = Math.floor(event.offsetX / step) * 7 + Math.min(6, Math.floor(event.offsetY / step));
    if (index !== hover) {
      hover = dayAt(index) ? index : -1;
      schedule();
      showTip(canvas);
    }
  };


  const leave = (): void => {
    hover = -1;
    tip.hidden = true;
    schedule();
  };

  for (const { canvas } of strips) {
    canvas.addEventListener("pointermove", point, { passive: true });
    canvas.addEventListener("pointerdown", point, { passive: true });
    canvas.addEventListener("pointerleave", leave, { passive: true });
  }

  // The arrow keys walk the days in the focused strip box: a week sideways, a day up or down.
  scroll.addEventListener("keydown", (event) => {
    const moves: Readonly<Record<string, number>> = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 };
    const move = moves[event.key];
    if (event.key === "Escape") {
      leave();
      return;
    }
    if (move === undefined || !frame) {
      return;
    }
    event.preventDefault();
    let next = hover < 0 ? frame.weeks * 7 - 1 : hover + move;
    while (next >= 0 && next < frame.weeks * 7 && !dayAt(next)) {
      next += move > 0 ? 1 : -1;
    }
    if (dayAt(next)) {
      hover = next;
      schedule();
      showTip(strips[0].canvas);
    }
  });
  scroll.addEventListener("blur", leave);

  const renderMonths = (): void => {
    months.replaceChildren();
    if (!frame) {
      return;
    }
    const monthFormat = new Intl.DateTimeFormat(READ_DATE_LOCALE[lang], { month: "short", timeZone: "UTC" });
    let lastMonth = -1;
    let lastWeek = -10;
    let lastLabel: HTMLElement | null = null;
    for (let week = 0; week < frame.weeks; week += 1) {
      const date = addUtcDays(frame.start, week * 7 + 6);
      const month = date.getUTCMonth();
      if (month === lastMonth) {
        continue;
      }
      lastMonth = month;
      if (week - lastWeek < 3) {
        // A sliver of a month at the start gives way to the next full one.
        lastLabel?.remove();
      }
      lastWeek = week;
      const label = make("span", "github-heatmap-month");
      label.style.gridColumn = String(week + 1);
      label.textContent = monthFormat.format(date);
      months.appendChild(label);
      lastLabel = label;
    }
  };

  const fit = (): void => {
    if (!frame) {
      return;
    }
    const available = scroll.clientWidth;
    if (available > 0) {
      cell = Math.max(8, Math.min(16, Math.floor((available - (frame.weeks - 1) * GAP) / frame.weeks)));
      scroll.style.setProperty("--github-heatmap-cell", `${cell}px`);
      scroll.style.setProperty("--github-heatmap-gap", `${GAP}px`);
    }
    draw();
    // When the weeks don't fit, start at the most recent ones.
    scroll.scrollLeft = scroll.scrollWidth;
  };

  const choose = (next: Period): void => {
    period = next;
    frame = frameFor(next);
    hover = -1;
    tip.hidden = true;
    for (const button of years.querySelectorAll("button")) {
      button.setAttribute("aria-pressed", String(button.dataset["period"] === String(next)));
    }
    for (const { canvas, byDate, total } of strips) {
      const sum = sumOf(byDate());
      const value = byDate === strips[0].byDate ? formatNumber(sum) : hoursText(Math.round(sum));
      total.textContent = value;
      canvas.setAttribute("aria-label", `${canvas === strips[0].canvas ? githubLabel : timeLabel}, ${periodName()}: ${value}`);
    }
    renderMonths();
    fit();
  };

  const renderYears = (): void => {
    const counts = new Map<number, number>();
    for (const [date, value] of Object.entries(github)) {
      const year = Number(date.slice(0, 4));
      counts.set(year, (counts.get(year) ?? 0) + value);
    }
    const hoursYears = new Set(Object.keys(wakatime).map((date) => Number(date.slice(0, 4))));
    // Years with real work in either strip: a handful of early contributions don't earn a button.
    const shown = [...new Set([...counts.keys(), ...hoursYears])]
      .filter((year) => (counts.get(year) ?? 0) >= 50 || hoursYears.has(year))
      .filter((year) => year <= today.getUTCFullYear())
      .sort((a, b) => b - a);
    years.replaceChildren();
    for (const choice of ["recent" as const, ...shown]) {
      const button = make("button", "heat-year");
      button.type = "button";
      button.dataset["period"] = String(choice);
      button.textContent = choice === "recent" ? statsLabel("past_year", "Past year") : String(choice);
      button.addEventListener("click", () => {
        choose(choice);
      });
      years.appendChild(button);
    }
  };

  // Fitted when the strip box is first shown and whenever its width changes, once a frame at most.
  let fitId = 0;
  let width = 0;
  new ResizeObserver(([entry]) => {
    const next = Math.round(entry?.contentRect.width ?? 0);
    if (next !== width && fitId === 0) {
      width = next;
      fitId = window.requestAnimationFrame(() => {
        fitId = 0;
        fit();
      });
    }
  }).observe(scroll);
  // Light and dark carry different inks: drawn again only when the theme changes.
  new MutationObserver(schedule).observe(document.documentElement, { attributeFilter: ["data-theme", "class"] });
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", schedule);

  return {
    update: (next, asOf) => {
      github = next;
      today = asOf;
      renderYears();
      choose(period);
    },
  };
}
