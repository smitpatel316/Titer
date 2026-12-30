import { expect, test } from "./fixtures";
test("CaspofunginPkDosingDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/caspofungin-pk-dosing.html");
  await expect(page.getByTestId("caspo-output")).toContainText("Load=70 / Maint=50 mg", { timeout: 25_000 });
  await page.getByTestId("caspo-tab-caspofungin-peds-bsa").click();
  await expect(page.getByTestId("caspo-output")).toContainText("Maint=40.0 mg");
  await page.getByTestId("caspo-bsa").fill("0");
  await expect(page.getByTestId("caspo-error")).toBeVisible();
  await page.getByTestId("caspo-bsa").fill("0.8");
  await page.getByTestId("caspo-tab-caspofungin-infusion-rate").click();
  await expect(page.getByTestId("caspo-output")).toContainText("Rate=250.0 mL/hr");
  await page.getByTestId("caspo-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Caspofungin Infusion,Value");
});
