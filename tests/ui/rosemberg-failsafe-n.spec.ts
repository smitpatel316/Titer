import { expect, test } from "./fixtures";

test("RosembergFailsafeNPanel computes weighted N+, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/rosemberg-failsafe-n.html");
  await expect(page.getByTestId("rosemberg-failsafe-n-panel")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("rfn-output")).toContainText("N+=");
  await page.getByTestId("rfn-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Study effect sizes and variances").fill("0.4 0");
  await expect(page.getByTestId("rfn-error")).toBeVisible();
});
