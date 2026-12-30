import { expect, test } from "./fixtures";
test("TheophyllinePkInfusionDialog switches tabs, validates weight, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/theophylline-pk-infusion.html");
  await expect(page.getByTestId("theo-output")).toContainText("Load=420 mg", { timeout: 25_000 });
  await page.getByTestId("theo-wt").fill("0");
  await expect(page.getByTestId("theo-error")).toBeVisible();
  await page.getByTestId("theo-wt").fill("70");
  await page.getByTestId("theo-tab-theophylline-infusion-rate").click();
  await expect(page.getByTestId("theo-output")).toContainText("Rate=33.6 mg/hr");
  await page.getByTestId("theo-tab-aminophylline-salt-conv").click();
  await expect(page.getByTestId("theo-output")).toContainText("Theo=400 mg");
  await page.getByTestId("theo-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Aminophylline Salt Conversion,Value");
});
