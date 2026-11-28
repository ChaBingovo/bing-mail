import { expect, test } from "bun:test";
import { handleScheduled } from "../src/handlers/maintenance";

test("the scheduled sweep reaps abandoned PENDING rows and never expires mail by age", async () => {
  const runs: string[] = [];
  const env = {
    DB: {
      prepare(sql: string) {
        runs.push(sql);
        const stmt = {
          bind: () => stmt,
          run: async () => ({ success: true, meta: { changes: 0 } }),
          all: async () => ({ results: [], success: true, meta: {} }),
          first: async () => null,
        };
        return stmt;
      },
      batch: async () => [],
    },
  } as any;
  await handleScheduled(env);
  expect(runs.some((sql) => sql.includes("error_reason='abandoned"))).toBe(true);
  expect(runs.some((sql) => /DELETE FROM messages\b/.test(sql))).toBe(false);
});
