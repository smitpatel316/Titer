import { expect, test } from "./fixtures";

test("CopheneticCorrTreePanel computes c/c^2/RMSE, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cophenetic-corr-tree.html");
  await expect(page.getByTestId("coph-output")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("coph-output")).toContainText("m=6");
  await page.getByTestId("coph-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Distance pairs").fill("1, 1\n1, 1\n1, 1");
  await expect(page.getByTestId("coph-error")).toBeVisible();
});
