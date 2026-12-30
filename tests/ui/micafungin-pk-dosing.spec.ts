import { expect, test } from "./fixtures";
test("MicafunginPkDosingDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/micafungin-pk-dosing.html");
  await expect(page.getByTestId("mica-output")).toContainText("Dose=100 mg", { timeout: 25_000 });
  await page.getByTestId("mica-wt").fill("0");
  await expect(page.getByTestId("mica-error")).toBeVisible();
  await page.getByTestId("mica-wt").fill("70");
  await page.getByTestId("mica-tab-micafungin-infusion-rate").click();
  await expect(page.getByTestId("mica-output")).toContainText("Rate=100.0 mL/hr");
  await page.getByTestId("mica-tab-micafungin-auc-mic").click();
  await expect(page.getByTestId("mica-output")).toContainText("AUC/MIC=");
  await page.getByTestId("mica-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Micafungin PK/PD,Value");
});
