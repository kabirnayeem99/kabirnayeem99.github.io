import type { APIRoute, GetStaticPaths } from "astro";
import routes from "../../data/site-content/routes.json";
import { isLang, LANGS } from "../../lib/locale-config";

// /bn/, /ar/ and /ur/ are what people type; each language's home is /bn.html and so on. A
// folder index that sends the reader on, and tells search engines which page is the real one.
export const getStaticPaths = (() =>
  LANGS.filter((lang) => lang !== "en").map((lang) => ({ params: { lang } }))) satisfies GetStaticPaths;

export const GET: APIRoute = ({ params, site }) => {
  const { lang } = params;
  if (lang === undefined || !isLang(lang)) return new Response(null, { status: 404 });
  const target = `/${routes.index[lang]}`;
  const canonical = new URL(target, site).toString();
  const html = `<!DOCTYPE html>
<html lang="${lang}">
<meta charset="utf-8">
<title>Naimul Kabir</title>
<meta name="robots" content="noindex">
<link rel="canonical" href="${canonical}">
<meta http-equiv="refresh" content="0; url=${target}">
<a href="${target}">${canonical}</a>
</html>
`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
};
