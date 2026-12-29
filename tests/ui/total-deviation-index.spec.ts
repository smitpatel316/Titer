import { expect, test } from "./fixtures";
test("TotalDeviationIndexPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/total-deviation-index.html");
  await expect(page.getByTestId("tdi-output")).toContainText('TDI90=', { timeout: 25_000 });
  await page.getByTestId("tdi-input").fill('10,11\n20,19');
  await expect(page.getByTestId("tdi-error")).toBeVisible();
  await page.getByTestId("tdi-input").fill('delta,2\n10,10.5\n20,19\n30,31.5\n40,39.5\n50,52');
  await page.getByTestId("tdi-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Total deviation index,Value');
});
