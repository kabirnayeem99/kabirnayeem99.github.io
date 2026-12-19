import { pickAtRandom } from "../../lib/home-shelf";

// The reading page renders every review line with the first one showing; each visit shows a
// random one instead.
const reviews = [...document.querySelectorAll<HTMLElement>("[data-review]")];
const [chosen] = pickAtRandom(reviews, 1);
if (chosen !== undefined) {
  for (const review of reviews) review.hidden = review !== chosen;
}
