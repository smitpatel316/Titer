import { expect, test } from "./fixtures";
test("AnidulafunginPkDosingDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/anidulafungin-pk-dosing.html");
  await expect(page.getByTestId("anid-output")).toContainText("Load=200 / Maint=100 mg", { timeout: 25_000 });
  await page.getByTestId("anid-tab-anidulafungin-infusion-rate").click();
  await expect(page.getByTestId("anid-output")).toContainText("Rate=1.05 mg/min");
  await page.getByTestId("anid-dose").fill("0");
  await expect(page.getByTestId("anid-error")).toBeVisible();
  await page.getByTestId("anid-dose").fill("100");
  await page.getByTestId("anid-tab-anidulafungin-auc-mic").click();
  await expect(page.getByTestId("anid-output")).toContainText("AUC/MIC=");
  await page.getByTestId("anid-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Anidulafungin PK/PD,Value");
});
