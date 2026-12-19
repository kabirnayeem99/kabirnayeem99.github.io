// On a phone the reading atlas and the wide charts are wider than the screen and slide sideways.
// The atlas (reading.css) opens on Bengal, the inset in the middle of the sheet:
// not at its left edge.
const atlas = document.querySelector<HTMLElement>("[data-atlas-opens-at]");
const opensAt = Number(atlas?.dataset["atlasOpensAt"]);

if (atlas && Number.isFinite(opensAt) && atlas.scrollWidth > atlas.clientWidth) {
  atlas.scrollLeft = atlas.scrollWidth * opensAt - atlas.clientWidth / 2;
}

// The year chart opens on the latest years, where the reading is (reading-charts.css). One
// read of the width and one write, once, on load.
for (const slide of document.querySelectorAll<HTMLElement>("[data-opens-at-end]")) {
  const room = slide.scrollWidth - slide.clientWidth;
  if (room > 0) slide.scrollLeft = document.documentElement.dir === "rtl" ? -room : room;
}
