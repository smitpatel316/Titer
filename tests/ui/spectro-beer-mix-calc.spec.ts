import { expect, test } from "./fixtures";

test("SpectroBeerMixDialog deconvolves mixtures, checks NA purity, normalizes pathlength, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/spectro-beer-mix-calc.html");
  await expect(page.getByTestId("spec-ca")).toHaveText("3.00 µM", { timeout: 25_000 });
  await expect(page.getByTestId("spec-cb")).toHaveText("4.00 µM");

  await page.getByTestId("spec-path").fill("0");
  await expect(page.getByTestId("spec-error")).toBeVisible();
  await page.getByTestId("spec-path").fill("1");

  await page.getByTestId("spec-tab-purity").click();
  await expect(page.getByTestId("spec-ngul")).toHaveText("100.0 ng/µL");
  await expect(page.getByTestId("spec-status")).toHaveText("Pure");

  await page.getByTestId("spec-tab-path").click();
  await expect(page.getByTestId("spec-norm")).toHaveText("2.50 AU");
  await expect(page.getByTestId("spec-rdil")).toHaveText("5.0×");
  await page.getByTestId("spec-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units");
});
