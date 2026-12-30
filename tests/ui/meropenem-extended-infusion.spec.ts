import { expect, test } from "./fixtures";
test("MeropenemExtendedInfusionDialog switches tabs, validates dose, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/meropenem-extended-infusion.html");
  await expect(page.getByTestId("mer-output")).toContainText("fT=80.4%", { timeout: 25_000 });
  await page.getByTestId("mer-dose").fill("0");
  await expect(page.getByTestId("mer-error")).toBeVisible();
  await page.getByTestId("mer-dose").fill("1000");
  await page.getByTestId("mer-tab-mero-renal-crcl").click();
  await expect(page.getByTestId("mer-output")).toContainText("1000 mg q12h");
  await page.getByTestId("mer-tab-mero-infusion-rate").click();
  await expect(page.getByTestId("mer-output")).toContainText("Rate=33.3 mL/h");
  await page.getByTestId("mer-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Extended-Infusion Pump Setup,Value");
});
