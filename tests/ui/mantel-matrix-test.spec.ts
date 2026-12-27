import { expect, test } from "./fixtures";

test("MantelMatrixPanel correlates matrices, validates symmetry, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/mantel-matrix-test.html");
  await expect(page.getByTestId("mantel-r")).toHaveText("1.000", { timeout: 25_000 });
  await page.getByTestId("mantel-method").selectOption("spearman");
  await expect(page.getByTestId("mantel-r")).toHaveText("1.000");
  await page.getByTestId("mantel-b-input").fill("0, 9, 5, 6, 10\n2, 0, 4, 5, 9\n5, 4, 0, 2, 6\n6, 5, 2, 0, 5\n10, 9, 6, 5, 0");
  await expect(page.getByTestId("mantel-error")).toBeVisible();
  await page.getByTestId("mantel-b-input").fill("0, 2, 5, 6, 10\n2, 0, 4, 5, 9\n5, 4, 0, 2, 6\n6, 5, 2, 0, 5\n10, 9, 6, 5, 0");
  await page.getByTestId("mantel-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});
