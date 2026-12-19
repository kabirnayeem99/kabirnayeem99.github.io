// The stats widgets' words in the page's language: StatsPageDocument writes them into the
// page as JSON (from widget_labels in pages/stats.json) except in English, the default here.
import { toRecord } from "./guards";

let labels: Record<string, unknown> | undefined;

function readLabels(): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(document.getElementById("stats-labels")?.textContent ?? "{}");
    return toRecord(parsed);
  } catch {
    return {};
  }
}

/** The label under `key` for this page, or the English `fallback`. */
export function statsLabel(key: string, fallback: string): string {
  labels ??= readLabels();
  const value = labels[key];
  return typeof value === "string" ? value : fallback;
}

/** WakaTime's "5,724 hrs 12 mins", with the units in the page's language. */
export function localUnits(text: string): string {
  return text.replace(/\bhrs\b/gu, statsLabel("hours", "hrs")).replace(/\bmins\b/gu, statsLabel("minutes", "mins"));
}
