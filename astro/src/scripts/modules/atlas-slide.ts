// On a phone the reading atlas and the wide charts are wider than the screen and slide sideways.
// The atlas (reading.css) opens on Bengal, the inset in the middle of the sheet: not at its left
// edge. The year chart opens on the latest years, where the reading is (reading-charts.css).
// Both are set in the page's first frame, before it is painted, on the layout that frame needs
// anyway: all the widths are read first, then the places are set.
requestAnimationFrame(() => {
  const places: (readonly [HTMLElement, number])[] = [];

  const atlas = document.querySelector<HTMLElement>("[data-atlas-opens-at]");
  const opensAt = Number(atlas?.dataset["atlasOpensAt"]);
  if (atlas && Number.isFinite(opensAt) && atlas.scrollWidth > atlas.clientWidth) {
    places.push([atlas, atlas.scrollWidth * opensAt - atlas.clientWidth / 2]);
  }

  const toEnd = document.documentElement.dir === "rtl" ? -1 : 1;
  for (const slide of document.querySelectorAll<HTMLElement>("[data-opens-at-end]")) {
    const room = slide.scrollWidth - slide.clientWidth;
    if (room > 0) places.push([slide, room * toEnd]);
  }

  for (const [element, left] of places) element.scrollLeft = left;
});
