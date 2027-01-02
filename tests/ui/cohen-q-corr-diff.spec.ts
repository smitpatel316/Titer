import { expect, test } from "./fixtures";

test("CohenQCorrDiffPanel computes q, Z, p, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cohen-q-corr-diff.html");
  await expect(page.getByTestId("cohen-q-corr-diff-panel")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("cq-output")).toContainText("q=");
  await page.getByTestId("cq-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Independent correlations and sample sizes").fill("1.2 80 0.35 75");
  await expect(page.getByTestId("cq-error")).toBeVisible();
});
