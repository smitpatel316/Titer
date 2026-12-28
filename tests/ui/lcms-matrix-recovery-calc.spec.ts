import { expect, test } from "./fixtures";

test("LcmsMatrixRecoveryDialog computes matrix factor, carryover & ISR, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/lcms-matrix-recovery-calc.html");
  await expect(page.getByTestId("lcms-rec")).toHaveText("80.0%", { timeout: 25_000 });
  await expect(page.getByTestId("lcms-mf")).toHaveText("1.00");

  await page.getByTestId("lcms-neat").fill("0");
  await expect(page.getByTestId("lcms-error")).toBeVisible();
  await page.getByTestId("lcms-neat").fill("10000");

  await page.getByTestId("lcms-tab-carryover").click();
  await expect(page.getByTestId("lcms-co-pct")).toHaveText("15.0%");

  await page.getByTestId("lcms-tab-isr").click();
  await expect(page.getByTestId("lcms-isr-rate")).toHaveText("83.3%");
  await page.getByTestId("lcms-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Sample #,Original,Repeat,%Diff,Limit ±20%");
});
