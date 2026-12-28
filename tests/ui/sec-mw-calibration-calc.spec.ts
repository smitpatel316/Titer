import { expect, test } from "./fixtures";

test("SecMwCalibrationDialog calibrates MW, computes resolution & loading, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/sec-mw-calibration-calc.html");
  await expect(page.getByTestId("sec-mw")).toContainText("kDa", { timeout: 25_000 });

  await page.getByTestId("sec-v0").fill("30");
  await expect(page.getByTestId("sec-error")).toBeVisible();
  await page.getByTestId("sec-v0").fill("8.0");

  await page.getByTestId("sec-tab-resolution").click();
  await expect(page.getByTestId("sec-rs")).toHaveText("2.00");

  await page.getByTestId("sec-tab-loading").click();
  await expect(page.getByTestId("sec-cv")).toContainText("23.56");
  await page.getByTestId("sec-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Value,Units");
});
