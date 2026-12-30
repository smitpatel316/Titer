import { expect, test } from "./fixtures";
test("ClsiEp10PrelimEvalPanel computes carryover & sr, validates runs, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep10-prelim-eval.html");
  await expect(page.getByTestId("ep10-output")).toContainText("Carry=0.20", { timeout: 25_000 });
  await page.getByTestId("ep10-low").fill("60");
  await expect(page.getByTestId("ep10-error")).toBeVisible();
  await page.getByTestId("ep10-low").fill("10");
  await expect(page.getByTestId("ep10-output")).toContainText("sr=");
  await page.getByTestId("ep10-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("CLSI EP10 Prelim Metric,Value,Note");
});
