import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // All test files share one Postgres database.
    fileParallelism: false,
    env: {
      TEST_DATABASE_URL:
        process.env.TEST_DATABASE_URL ?? "postgres://memcard:memcard@localhost:5433/memcard_test",
    },
  },
});
