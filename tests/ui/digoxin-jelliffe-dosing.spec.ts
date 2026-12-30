import { expect, test } from "./fixtures";
test("DigoxinJelliffeDosingDialog switches tabs, validates IBW, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/digoxin-jelliffe-dosing.html");
  await expect(page.getByTestId("dig-output")).toContainText("Load=646 mcg", { timeout: 25_000 });
  await page.getByTestId("dig-ibw").fill("0");
  await expect(page.getByTestId("dig-error")).toBeVisible();
  await page.getByTestId("dig-ibw").fill("70");
  await page.getByTestId("dig-tab-digoxin-clearance-maintenance").click();
  await expect(page.getByTestId("dig-output")).toContainText("Maint=127 mcg/d");
  await page.getByTestId("dig-tab-digoxin-css-predict").click();
  await expect(page.getByTestId("dig-output")).toContainText("Css=0.79 ng/mL");
  await page.getByTestId("dig-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Digoxin Steady-State Prediction,Value");
});
