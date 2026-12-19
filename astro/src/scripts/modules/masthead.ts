// Just before the masthead (#top) opens as a popover and leaves the page, hand its height to
// the placeholder that holds its place (layout.css), so nothing below it moves.
const masthead = document.getElementById("top");
const site = masthead?.parentElement;
if (masthead && site) {
  masthead.addEventListener("beforetoggle", () => {
    if (!masthead.matches(":popover-open")) {
      site.style.setProperty("--masthead-h", `${String(masthead.getBoundingClientRect().height)}px`);
    }
  });
}
