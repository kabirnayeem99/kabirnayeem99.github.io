// Draws the link-preview card (public/assets/images/og-card.png, 1200 × 630) from the site's own
// paper, ink, hand and sketch, with the words taken from the content: the English name and
// tagline large, then each language the site is written in, in its own script.
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { pageSchemas, siteSchema } from "../src/lib/content-schema.ts";
import indexJson from "../src/data/site-content/pages/index.json" with { type: "json" };
import siteJson from "../src/data/site-content/site.json" with { type: "json" };
import { runCli } from "./cli.ts";

const HELP = `Usage: node scripts/og-card.ts [-h]

Draws public/assets/images/og-card.png, the card a link to the site shows, from the site's
fonts, colours and avatar sketch and the names and taglines in src/data/site-content.
Run it after changing those, then look at the picture.
`;

const PUBLIC = fileURLToPath(new URL("../public/", import.meta.url));
const OUTPUT = join(PUBLIC, "assets/images/og-card.png");
const ORIGIN = "https://og-card.invalid";
const TYPES: Readonly<Record<string, string>> = { ".woff2": "font/woff2", ".svg": "image/svg+xml" };
const LANGS = ["en", "bn", "ar", "ur"] as const;

function escapeHtml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function cardHtml(): string {
  const header = pageSchemas.index.parse(indexJson).locales;
  const site = siteSchema.parse(siteJson);
  const en = header.en.header;
  const others = LANGS.filter((lang) => lang !== "en").map((lang) => {
    const dir = site.locales[lang].dir;
    return `<li lang="${lang}" dir="${dir}"><b>${escapeHtml(header[lang].header.site_title)}</b>${escapeHtml(header[lang].header.tagline)}</li>`;
  });
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><style>
@font-face { font-family: Hand; src: url("/assets/fonts/hand-latin.woff2"); }
@font-face { font-family: Hand; src: url("/assets/fonts/hand-bengali.woff2"); unicode-range: U+0980-09FF, U+200C-200D; }
@font-face { font-family: Hand; src: url("/assets/fonts/hand-arabic.woff2"); unicode-range: U+0600-06FF, U+0750-077F, U+FB50-FDFF, U+FE70-FEFF; }
* { margin: 0; box-sizing: border-box; }
html, body { width: 1200px; height: 630px; }
body {
  background: #faf8f3; color: #17140f; font-family: Hand, serif; overflow: hidden; position: relative;
  padding: 50px 84px 0;
}
body::before {
  content: ""; position: absolute; inset: auto -40px -90px auto; width: 760px; height: 370px;
  background: url("/assets/images/watermark/index.svg") no-repeat center / contain; opacity: .05;
}
.sketch { position: absolute; right: 70px; top: 58px; width: 330px; }
h1 { font-weight: 400; font-size: 100px; line-height: 1; letter-spacing: -.5px; }
.rule { display: block; width: 240px; height: 32px; margin: 2px 0 0; color: #1d5c43; }
.tagline { font-size: 38px; color: #4e483f; margin-top: 10px; }
ul { list-style: none; padding: 0; margin-top: 22px; display: grid; gap: 2px; }
li { font-size: 31px; color: #4e483f; display: flex; gap: 16px; align-items: baseline; }
li[dir="rtl"] { justify-content: flex-start; width: max-content; }
li b { font-weight: 400; color: #17140f; font-size: 36px; }
footer {
  position: absolute; left: 84px; right: 84px; bottom: 30px; display: flex;
  align-items: baseline; border-top: 2px solid #17140f; padding-top: 14px; font-size: 27px; color: #1d5c43;
}
</style></head><body>
<img class="sketch" src="/assets/images/avatar-sketch.svg" alt="">
<h1>${escapeHtml(en.site_title)}</h1>
<svg class="rule" viewBox="0 0 300 40" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"><path d="M6 26C40 30 70 12 104 18s52 16 88 6 60-18 82-6c10 6 4 14-6 12"/></svg>
<p class="tagline">${escapeHtml(en.tagline)}</p>
<ul>${others.join("")}</ul>
<footer>${escapeHtml(new URL(site.base_url).host)}</footer>
</body></html>`;
}

await runCli({ name: "og-card.ts", help: HELP, flags: [] }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
    const html = cardHtml();
    await page.route(`${ORIGIN}/**`, async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/") {
        await route.fulfill({ contentType: "text/html", body: html });
        return;
      }
      const type = TYPES[extname(path)];
      if (type === undefined) {
        await route.abort();
        return;
      }
      await route.fulfill({ contentType: type, body: await readFile(join(PUBLIC, path)) });
    });
    await page.goto(`${ORIGIN}/`, { waitUntil: "load" });
    await page.evaluate(async () => document.fonts.ready.then(() => undefined));
    await page.screenshot({ path: OUTPUT, type: "png" });
    process.stderr.write(`og-card.ts: wrote ${OUTPUT}\n`);
    return 0;
  } finally {
    await browser.close();
  }
});
