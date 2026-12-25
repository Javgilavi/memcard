import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);

/**
 * End-to-end tests run against a production build on a real database, seeded
 * with the seed catalogue (`pnpm bootstrap`). Each test signs up a fresh user.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "mobile", use: { ...devices["Pixel 7"] } },
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    command: `pnpm start --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    env: {
      BETTER_AUTH_URL: `http://localhost:${PORT}`,
      AUTH_RATE_LIMIT: "off",
      // Emails (password resets) are written to apps/web/.e2e-outbox instead of sent (e2e/outbox.ts).
      EMAIL_OUTBOX_DIR: ".e2e-outbox",
      // Lets digest.spec.ts run the weekly email's cron by hand.
      CRON_SECRET: "e2e-cron-secret",
      // Earlier local runs' subscribers count towards the daily cap too.
      DIGEST_DAILY_LIMIT: "100000",
      // As if a store were connected to the project (backup.spec.ts).
      BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_e2e_nothing",
      // Writes down which copies of pages Vercel would clear, for visitor-copies.spec.ts, and
      // answers for Steam (steam-friends.spec.ts), Vercel's storage and Discord.
      NODE_OPTIONS: ["cleared-copies", "fake-steam", "fake-services"]
        .map((name) => `--require ./e2e/${name}.cjs`)
        .join(" "),
    },
  },
});
