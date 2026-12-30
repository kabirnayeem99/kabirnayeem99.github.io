// The skill and project stickers' logos as one sprite, fetched once and cached, instead of inlined in
// every page that lists the skills (SkillStickers.astro, ProjectGallery.astro: <use href="…#name">).
import skillsData from "../../../data/site-content/skills.json";
import { ICONS, toIconName } from "../../../lib/icons";
import { loadProjectPageContent } from "../../../lib/work-project-content";

export function GET(): Response {
  const projects = loadProjectPageContent("en").groups.flatMap((group) => group.items);
  const names = new Set([
    ...skillsData.groups.flatMap((group) =>
      group.items.flatMap((item) => ("icon" in item && typeof item.icon === "string" ? [toIconName(item.icon, `skills.json ${item.name}`)] : [])),
    ),
    ...projects.flatMap((project) => (project.stickers ?? []).map((sticker) => sticker.icon)),
  ]);
  const symbols = [...names].map((name) => `<symbol id="${name}" viewBox="${ICONS[name].viewBox}">${ICONS[name].body}</symbol>`);
  return new Response(`<svg xmlns="http://www.w3.org/2000/svg">${symbols.join("")}</svg>\n`, {
    headers: { "Content-Type": "image/svg+xml; charset=utf-8" },
  });
}
