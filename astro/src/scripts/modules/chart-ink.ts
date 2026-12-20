// The chart palette shared by the stats widgets.

const CHART_SLOTS = 6;

/**
 * The paper palette (--chart-1…6 in src/styles/widgets/chart-tokens.css, one set per theme), handed out in
 * its fixed order so neighbouring segments stay apart. API-supplied colours are ignored.
 */
export function chartColor(index: number): string {
  return `var(--chart-${(index % CHART_SLOTS) + 1})`;
}
