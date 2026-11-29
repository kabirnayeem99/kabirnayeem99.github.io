import { keepAndFill, pickAtRandom } from "../../lib/home-shelf";

// The home shelf ships every hand-picked book, the newest few visible. Each visit shows a
// random few instead (the ones marked to keep always among them), still newest first; "Last read" keeps the first slot. The others are
// removed rather than hidden, so goodreads-loader's trim sees the shelf it always has.
const widget = document.querySelector<HTMLElement>(".goodreads-widget[data-shelf-picks]");
const count = Number(widget?.dataset["shelfPicks"]);
if (widget !== null && Number.isInteger(count) && count > 0) {
  const picks = [...widget.querySelectorAll<HTMLElement>("[data-shelf-pick]")];
  const shown = keepAndFill(picks, count, (pick) => pick.hasAttribute("data-shelf-keep"), pickAtRandom);
  for (const pick of picks) {
    if (shown.has(pick)) pick.hidden = false;
    else pick.remove();
  }
}
