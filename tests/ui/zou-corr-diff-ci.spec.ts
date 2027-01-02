import { expect, test } from "./fixtures";

test("ZouCorrDiffCiPanel computes independent & dependent Zou CIs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/zou-corr-diff-ci.html");
  await expect(page.getByTestId("zou-corr-diff-ci-panel")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("zou-output")).toContainText("CI=[");
  await page.getByTestId("zou-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Comparison design").selectOption("dependent-overlapping");
  await expect(page.getByTestId("zou-output")).toContainText("c=");
  await page.getByLabel("Correlation r1").fill("1.5");
  await expect(page.getByTestId("zou-error")).toBeVisible();
});
