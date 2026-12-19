import "./common-page";
import "../modules/back-to-top";

// The road is drawn only on the project page, and only once the reader starts down it: its
// code is fetched on the first scroll, never on a page that has no road.
if (document.querySelector(".project-route") !== null) {
  window.addEventListener(
    "scroll",
    () => {
      void import("../modules/route-road");
    },
    { once: true, passive: true },
  );
}
