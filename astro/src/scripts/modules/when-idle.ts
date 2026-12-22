// Runs work once the browser has nothing better to do (or after two seconds, if it never does):
// upkeep the reader would not notice waiting for.
export function whenIdle(run: () => void): void {
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(run, { timeout: 2000 });
    return;
  }
  window.setTimeout(run, 250);
}
