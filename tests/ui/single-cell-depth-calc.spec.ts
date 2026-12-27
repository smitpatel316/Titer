import { expect, test } from "./fixtures";

test("SingleCellDepthDialog computes doublets, seq budget, rare-cell power, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/single-cell-depth-calc.html");
  await expect(page.getByTestId("sc-doublet")).toHaveText("8.0%", { timeout: 25_000 });

  await page.getByTestId("sc-cells").fill("0");
  await expect(page.getByTestId("sc-error")).toBeVisible();
  await page.getByTestId("sc-cells").fill("10000");

  await page.getByTestId("sc-tab-seq").click();
  await expect(page.getByTestId("sc-reads")).toHaveText("500M");
  await expect(page.getByTestId("sc-lanes")).toHaveText("1.25");

  await page.getByTestId("sc-tab-power").click();
  await expect(page.getByTestId("sc-pow-cells")).toBeVisible();
  await page.getByTestId("sc-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});
