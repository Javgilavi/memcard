import { t } from "@/lib/i18n";

// Built once at deploy time; the service worker (public/sw.js) stores it and
// shows it when a page can't load without a connection.
export const dynamic = "force-static";

/** The card mark from src/app/icon.svg, inlined so the page needs no other file. */
const MARK = `<svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="-8 -5 112 112">
<path d="M10 0H70L96 26V92a10 10 0 0 1-10 10H10A10 10 0 0 1 0 92V10A10 10 0 0 1 10 0Z" fill="var(--signal)"/>
<rect x="18" y="66" width="60" height="14" rx="3" fill="var(--paper)"/>
</svg>`;

/** The favicon inline too, so the browser doesn't ask for /favicon.ico (a 404) while offline. */
const ICON = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -5 112 112"><path d="M10 0H70L96 26V92a10 10 0 0 1-10 10H10A10 10 0 0 1 0 92V10A10 10 0 0 1 10 0Z" fill="#cf3c22"/><rect x="18" y="66" width="60" height="14" rx="3" fill="#f4efe6"/></svg>',
)}`;

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * One self-contained page (inline styles and mark, no scripts or stylesheets
 * to fetch), so it renders with nothing but itself in the cache. Retrying
 * reloads the address the visitor asked for, and it does so on its own when
 * the connection comes back.
 */
export function GET() {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#f4efe6" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#151412" media="(prefers-color-scheme: dark)">
<link rel="icon" href="${ICON}">
<title>${escapeHtml(t("app.offlineTitle"))} · ${escapeHtml(t("brand.name"))}</title>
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
</style>
</head>
<body>
<main>
${MARK}
<h1>${escapeHtml(t("app.offlineTitle"))}</h1>
<p>${escapeHtml(t("app.offlineBody"))}</p>
<button type="button" onclick="location.reload()">${escapeHtml(t("app.offlineRetry"))}</button>
</main>
<script>addEventListener("online", () => location.reload());</script>
</body>
</html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
