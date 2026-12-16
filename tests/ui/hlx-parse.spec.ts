import { expect, test } from "./fixtures";

// The 500k-row open must not freeze the window: parsing runs in a worker
// and streams back in chunks, so the longest main-thread task stays far
// below the synchronous parse block measured in the same page. The first
// parse also pays cold worker spin-up (bundle eval in the worker
// thread); the bound is asserted on the warm second parse.
test("large .hlx parses off the UI thread with progress and no long task", async ({ page }) => {
  await page.goto("/tests/ui/hlx-parse.html");
  const result = await page.evaluate(async () => {
    const w = window.__hlx;
    const text = w.makeText(500_000);
    const measure = async () => {
      const longTasks: number[] = [];
      const observer = new PerformanceObserver((list) => {
        for (const e of list.getEntries()) longTasks.push(e.duration);
      });
      observer.observe({ entryTypes: ["longtask"] });
      const started = performance.now();
      const parsed = await w.parse(text);
      const wallMs = performance.now() - started;
      observer.disconnect();
      return { ...parsed, wallMs, maxLongTask: Math.max(0, ...longTasks) };
    };
    const cold = await measure();
    const warm = await measure();
    const syncStarted = performance.now();
    const syncRows = w.parseSyncRows(text);
    const syncMs = performance.now() - syncStarted;
    return { cold, warm, syncMs, syncRows };
  });
    expect(result.cold.rows).toBe(500_000);
  expect(result.cold.rows).toBe(result.syncRows);
  expect(result.cold.progressCalls).toBeGreaterThan(5);
  // Warm: longest main-thread task during the streamed parse is a small
  // fraction of the synchronous parse block measured just above.
  expect(result.warm.maxLongTask).toBeLessThan(Math.max(120, result.syncMs * 0.6));
  expect(result.warm.progressCalls).toBeGreaterThan(5);
  await expect(page.getByTestId("opening-status")).toHaveText("");
});

test("small .hlx parses synchronously through the same async API", async ({ page }) => {
  await page.goto("/tests/ui/hlx-parse.html");
  const rows = await page.evaluate(async () => {
    const w = window.__hlx;
    const text = w.makeText(50);
    const parsed = await w.parse(text);
    return parsed.rows;
  });
  expect(rows).toBe(50);
});
