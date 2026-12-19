// On a phone the reading atlas is wider than the screen and slides sideways (reading.css).
// It opens on Bengal, the inset in the middle of the sheet, rather than at its left edge.
const atlas = document.querySelector<HTMLElement>("[data-atlas-opens-at]");
const opensAt = Number(atlas?.dataset["atlasOpensAt"]);

if (atlas && Number.isFinite(opensAt) && atlas.scrollWidth > atlas.clientWidth) {
  atlas.scrollLeft = atlas.scrollWidth * opensAt - atlas.clientWidth / 2;
}
