import { expect, test } from "./fixtures";

test("BioUnitConverterDialog converts cross-family with MW, refuses blank MW, and computes stock mass", async ({ page }) => {
  await page.goto("/tests/ui/bio-unit-converter.html");
  await expect(page.getByTestId("bu-out-0")).toHaveText("20", { timeout: 25_000 });

  await page.getByTestId("bu-mw").fill("");
  await expect(page.getByTestId("bu-error")).toContainText("Molecular weight");

  await page.getByTestId("bu-mw").fill("500");
  await page.getByTestId("bu-tab-prep").click();
  await expect(page.getByTestId("bu-stock-mass")).toContainText("10.00 mg");
});
