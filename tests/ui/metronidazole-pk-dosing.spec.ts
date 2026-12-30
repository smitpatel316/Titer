import { expect, test } from "./fixtures";
test("MetronidazolePkDosingDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/metronidazole-pk-dosing.html");
  await expect(page.getByTestId("metro-output")).toContainText("Daily=1500 mg", { timeout: 25_000 });
  await page.getByTestId("metro-tab-metro-infusion-rate").click();
  await expect(page.getByTestId("metro-output")).toContainText("Rate=100 mL/hr");
  await page.getByTestId("metro-min").fill("0");
  await expect(page.getByTestId("metro-error")).toBeVisible();
  await page.getByTestId("metro-min").fill("60");
  await page.getByTestId("metro-tab-metro-auc-mic").click();
  await expect(page.getByTestId("metro-output")).toContainText("AUC/MIC=");
  await page.getByTestId("metro-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metronidazole PK/PD,Value");
});
