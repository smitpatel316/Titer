import { expect, test } from "./fixtures";

test("NgsSequencingDialog edits all 3 tabs live and emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/ngs-sequencing-calc.html");
  await expect(page.getByTestId("ngs-stock-nm")).toHaveText("50.00 nM", { timeout: 25_000 });
  await expect(page.getByTestId("ngs-lib-vol")).toHaveText("2.00 µL");

  await page.getByTestId("ngs-conc-input").fill("26.4");
  await expect(page.getByTestId("ngs-stock-nm")).toHaveText("100.00 nM");
  await expect(page.getByTestId("ngs-lib-vol")).toHaveText("1.00 µL");

  await page.getByTestId("ngs-tab-coverage").click();
  await expect(page.getByTestId("ngs-raw-gb")).toHaveText("100.00 Gb");
  await expect(page.getByTestId("ngs-clusters")).toHaveText("333.33 M");

  await page.getByTestId("ngs-depth-input").fill("5");
  await expect(page.getByTestId("ngs-lw-cov")).toHaveText("99.33%");

  await page.getByTestId("ngs-tab-pool").click();
  await expect(page.getByTestId("ngs-per-sample")).toHaveText("19.00 M");
  await expect(page.getByTestId("ngs-status")).toHaveText("Pass");

  await page.getByTestId("ngs-samples-input").fill("30");
  await expect(page.getByTestId("ngs-status")).toHaveText("Below Target");

  await page.getByTestId("ngs-samples-input").fill("");
  await expect(page.getByTestId("ngs-error")).toBeVisible();

  await page.getByTestId("ngs-samples-input").fill("20");
  await page.getByTestId("ngs-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units / Notes");
});
