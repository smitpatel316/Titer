import { expect, test } from "./fixtures";
test("SingleCellMultipletPoissonDialog switches tabs, validates loaded, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/single-cell-multiplet-poisson.html");
  await expect(page.getByTestId("sc-output")).toContainText("Multiplet=4.9%", { timeout: 25_000 });
  await page.getByTestId("sc-loaded").fill("0");
  await expect(page.getByTestId("sc-error")).toBeVisible();
  await page.getByTestId("sc-loaded").fill("10000");
  await page.getByTestId("sc-tab-sc-target-load-cells").click();
  await expect(page.getByTestId("sc-output")).toContainText("Vol=10.0 µL");
  await page.getByTestId("sc-tab-sc-sequencing-reads-budget").click();
  await expect(page.getByTestId("sc-output")).toContainText("Reads=180 M");
  await page.getByTestId("sc-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("scRNA Sequencing Read Budget,Value");
});
