import "../modules/image-guard";
import "../modules/language-switcher";
import "../modules/masthead";
import "../modules/theme-toggle";
import "../modules/umami-events";
import "../modules/year";
import "../modules/service-worker-register";
import "../modules/reveal";
import "../modules/drift";

// the lamplight under the cursor: fetched on the first mouse move, so it costs nothing before
if (window.matchMedia("(pointer: fine)").matches) {
  const light = (event: PointerEvent): void => {
    if (event.pointerType !== "mouse") return;
    document.removeEventListener("pointermove", light);
    void import("../modules/lamplight").then(({ lightLamp }) => {
      lightLamp();
    });
  };
  document.addEventListener("pointermove", light, { passive: true });
}
