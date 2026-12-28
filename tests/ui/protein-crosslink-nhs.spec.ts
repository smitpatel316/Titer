import { expect, test } from "./fixtures";
test("ProteinCrosslinkNhsDialog switches tabs, validates mass, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/protein-crosslink-nhs.html");
  await expect(page.getByTestId("nhs-output")).toContainText("DMSO:", { timeout: 25_000 });
  await page.getByTestId("nhs-tab-dol-spectro").click();
  await expect(page.getByTestId("nhs-output")).toContainText("DOL:");
  await page.getByTestId("nhs-tab-hydrolysis-half-life").click();
  await expect(page.getByTestId("nhs-output")).toContainText("t½:");
  await page.getByTestId("nhs-tab-molar-excess-rxn").click();
  await page.getByTestId("nhs-mg").fill("0");
  await expect(page.getByTestId("nhs-error")).toBeVisible();
  await page.getByTestId("nhs-mg").fill("1");
  await page.getByTestId("nhs-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Value");
});