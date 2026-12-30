import { expect, test } from "./fixtures";
test("DnaFootprintingDnaseDialog switches tabs, validates probe fmol, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/dna-footprinting-dnase.html");
  await expect(page.getByTestId("dfp-output")).toContainText("Act=2000 CPM/fmol", { timeout: 25_000 });
  await page.getByTestId("dfp-fmol").fill("0");
  await expect(page.getByTestId("dfp-error")).toBeVisible();
  await page.getByTestId("dfp-fmol").fill("100");
  await page.getByTestId("dfp-tab-dnase-titration-dilution").click();
  await expect(page.getByTestId("dfp-output")).toContainText("Dil=100×");
  await page.getByTestId("dfp-tab-footprint-protection").click();
  await expect(page.getByTestId("dfp-output")).toContainText("Prot=75.0%");
  await page.getByTestId("dfp-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Footprint Protection Quantification,Value");
});
