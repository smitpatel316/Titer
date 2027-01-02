import { expect, test } from "./fixtures";

test("MengDepCorrPanel computes Meng Z-test, validates PD matrix, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/meng-dep-corr.html");
  await expect(page.getByTestId("meng-dep-corr-panel")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("mdc-output")).toContainText("Z=");
  await page.getByTestId("mdc-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Overlapping correlations and sample size").fill("0.9 0.9 -0.9 100");
  await expect(page.getByTestId("mdc-error")).toBeVisible();
});
