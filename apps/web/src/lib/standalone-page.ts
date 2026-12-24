import { t } from "./i18n";

/** The card mark from src/app/icon.svg, inlined so the page needs no other file. */
const MARK = `<svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="-8 -5 112 112">
<path d="M10 0H70L96 26V92a10 10 0 0 1-10 10H10A10 10 0 0 1 0 92V10A10 10 0 0 1 10 0Z" fill="var(--signal)"/>
<rect x="18" y="66" width="60" height="14" rx="3" fill="var(--paper)"/>
</svg>`;

/** The favicon inline too, so the browser doesn't ask for /favicon.ico. */
const ICON = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -5 112 112"><path d="M10 0H70L96 26V92a10 10 0 0 1-10 10H10A10 10 0 0 1 0 92V10A10 10 0 0 1 10 0Z" fill="#cf3c22"/><rect x="18" y="66" width="60" height="14" rx="3" fill="#f4efe6"/></svg>',
)}`;

export const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * One self-contained page with a heading, a sentence and a button: inline styles and mark, no
 * scripts or stylesheets to fetch. For when the rest of the site isn't there (app/offline), or
 * hasn't been asked for yet (app/browser-check). `button`, `script` and `style` are our own code.
 */
export function standalonePage({
  heading,
  body,
  button,
  script,
  style = "",
}: {
  heading: string;
  body: string;
  button: string;
  script: string;
  style?: string;
}) {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#f4efe6" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#151412" media="(prefers-color-scheme: dark)">
<link rel="icon" href="${ICON}">
<title>${escapeHtml(heading)} · ${escapeHtml(t("brand.name"))}</title>
<style>
  /* Mirrors --paper, --ink, --ink-muted, --signal, --on-signal and the button ledge in app/globals.css: update together. */
  :root { --paper: #f4efe6; --ink: #1b1a17; --muted: #6b665d; --signal: #cf3c22; --on-signal: #fffbf4; --ledge: #8f2a18; color-scheme: light dark; }
  @media (prefers-color-scheme: dark) {
    :root { --paper: #151412; --ink: #f1ece2; --muted: #a39d92; --signal: #ff6a4d; --on-signal: #151412; --ledge: #b04a36; }
  }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100dvh; display: grid; place-items: center; padding: 24px; background: var(--paper); color: var(--ink); font: 16px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; text-align: center; }
  main { max-width: 22rem; }
  svg { height: 72px; width: auto; }
  h1 { margin: 20px 0 8px; font-size: 1.5rem; letter-spacing: -0.02em; }
  p { margin: 0 0 24px; color: var(--muted); }
  button { font: inherit; font-weight: 600; padding: 10px 20px; border: 0; border-radius: 4px; background: var(--signal); color: var(--on-signal); box-shadow: 0 3px 0 var(--ledge); cursor: pointer; }
  button:active { transform: translateY(2px); box-shadow: 0 1px 0 var(--ledge); }
  button:focus-visible { outline: 2px solid var(--signal); outline-offset: 3px; }
${style}</style>
</head>
<body>
<main>
${MARK}
<h1>${escapeHtml(heading)}</h1>
<p>${escapeHtml(body)}</p>
${button}
</main>
<script>${script}</script>
</body>
</html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
