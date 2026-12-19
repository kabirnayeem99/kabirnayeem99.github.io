// The home shelf's book notes for one language, { cover file name: [what, why] }, fetched by
// book-notes.ts when the shelf is first used, so the notes stay out of every home page's HTML.
import type { GetStaticPaths } from "astro";
import { bookNotesSchema } from "../../../lib/content-schema";
import { readSiteContentFile } from "../../../lib/content-loader-shared";
import { LANGS, type Lang } from "../../../lib/locale-config";

export const getStaticPaths = (() => LANGS.map((lang) => ({ params: { lang } }))) satisfies GetStaticPaths;

function isLang(value: string | undefined): value is Lang {
  return LANGS.some((lang) => lang === value);
}

export function GET({ params }: { readonly params: { readonly lang?: string } }): Response {
  const { lang } = params;
  if (!isLang(lang)) return new Response(null, { status: 404 });
  const notes = readSiteContentFile("book-notes.json", bookNotesSchema);
  const body = Object.fromEntries(Object.entries(notes.books).map(([cover, note]) => [cover, [note[lang].what, note[lang].why]]));
  return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json; charset=utf-8" } });
}
