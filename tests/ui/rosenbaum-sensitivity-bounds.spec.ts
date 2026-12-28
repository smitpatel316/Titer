import { expect, test } from "./fixtures";
test("RosenbaumSensitivityBoundsPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/rosenbaum-sensitivity-bounds.html");
  await expect(page.getByTestId("rosen-output")).toContainText('p-upper=', { timeout: 25_000 });
  await page.getByTestId("rosen-input").fill('1, 2, NaN, 4, 5');
  await expect(page.getByTestId("rosen-error")).toBeVisible();
  await page.getByTestId("rosen-input").fill('1, 2, 3, 4, 5, 6, 7, 8');
  await page.getByTestId("rosen-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Rosenbaum sensitivity (sign score),Value');
});
