/**
 * Where to go after signing in: only a path on this site. Resolved the way browsers do, because
 * they read a backslash or a tab after the first slash as another site's address, not as a path.
 */
export function safeNext(next: string | undefined) {
  if (!next?.startsWith("/")) return "/";
  const here = "https://memcard.invalid";
  try {
    const url = new URL(next, here);
    // `/..//evil.example` stays on this origin but leaves a path that starts with two slashes.
    if (url.origin !== here || url.pathname.startsWith("//")) return "/";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/";
  }
}
