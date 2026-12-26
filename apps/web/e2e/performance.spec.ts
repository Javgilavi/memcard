import { expect, type Page, test } from "@playwright/test";

/**
 * Speed budgets. Local numbers (Oct 2026): server responds in 30–90 ms on
 * the 169-game seed and 50–150 ms on the full ~175k-game catalogue, the
 * largest paint lands under 250 ms, ~520 KB of JavaScript (uncompressed).
 * Limits leave room for slower CI machines but catch real regressions: a
 * slow query, a heavy dependency in the client bundle, an unoptimised image.
 */
const BUDGET = {
  serverMs: 800,
  largestPaintMs: 2500,
  scriptKB: 650,
  imageKB: 250,
  /**
   * All the pictures a phone loads before anyone scrolls: those on screen and, how far depends on
   * the browser, those further down. In the one CI uses, the front page's come to ~535 KB and
   * Browse's to ~455 KB (Dec 2026); with covers made for bigger screens they were over 1.5 MB.
   */
  phoneImagesKB: 750,
};

async function measure(page: Page, path: string) {
  await page.goto(path); // warm the server's caches first
  // By URL: each file counts once, even if the browser reports its response twice
  // (seen in CI, where the measured total came out at exactly double).
  const scripts = new Map<string, number>();
  const images = new Map<string, number>();
  const pending: Promise<void>[] = [];
  page.on("response", (response) => {
    const type = response.request().resourceType();
    if (type !== "script" && type !== "image") return;
    pending.push(
      response
        .body()
        .then((body) => {
          (type === "script" ? scripts : images).set(response.url(), body.length / 1024);
        })
        .catch(() => {}),
    );
  });
  await page.goto(path, { waitUntil: "load" });
  const [serverMs, largestPaintMs] = await page.evaluate(async () => {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    const lcp = await new Promise<number>((resolve) => {
      new PerformanceObserver((list) => {
        const entries = list.getEntries();
        resolve(entries[entries.length - 1]?.startTime ?? 0);
      }).observe({ type: "largest-contentful-paint", buffered: true });
      setTimeout(() => resolve(0), 3000);
    });
    return [nav.responseStart - nav.requestStart, lcp];
  });
  await Promise.all(pending);
  page.removeAllListeners("response");
  return {
    serverMs,
    largestPaintMs,
    scriptKB: [...scripts.values()].reduce((a, b) => a + b, 0),
    images: [...images].map(([url, kb]) => ({ url, kb })),
  };
}

for (const path of ["/", "/games", "/games/hades", "/releases", "/search?q=zelda"]) {
  test(`${path} stays within the speed budget`, async ({ page }) => {
    const m = await measure(page, path);
    const report = `${path}: server ${Math.round(m.serverMs)} ms, paint ${Math.round(m.largestPaintMs)} ms, JS ${Math.round(m.scriptKB)} KB`;
    test.info().annotations.push({ type: "perf", description: report });
    expect(m.serverMs, report).toBeLessThan(BUDGET.serverMs);
    expect(m.largestPaintMs, report).toBeLessThan(BUDGET.largestPaintMs);
    expect(m.scriptKB, report).toBeLessThan(BUDGET.scriptKB);
    const heavy = m.images
      .filter((i) => i.kb > BUDGET.imageKB)
      .map((i) => `${i.url} ${Math.round(i.kb)} KB`);
    expect(heavy, `images over ${BUDGET.imageKB} KB`).toEqual([]);
    if (test.info().project.name === "mobile") {
      const allKB = m.images.reduce((sum, { kb }) => sum + kb, 0);
      expect(allKB, `${path}: ${Math.round(allKB)} KB of images`).toBeLessThan(
        BUDGET.phoneImagesKB,
      );
    }
  });
}
