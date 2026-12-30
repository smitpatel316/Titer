import { expect, test } from "./fixtures";
test("TigecyclinePkDosingDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/tigecycline-pk-dosing.html");
  await expect(page.getByTestId("tige-output")).toContainText("Load=100 / Maint=50 mg", { timeout: 25_000 });
  await page.getByTestId("tige-tab-tige-infusion-rate").click();
  await expect(page.getByTestId("tige-output")).toContainText("Conc=0.50 mg/mL");
  await page.getByTestId("tige-vol").fill("0");
  await expect(page.getByTestId("tige-error")).toBeVisible();
  await page.getByTestId("tige-vol").fill("100");
  await page.getByTestId("tige-tab-tige-fauc-mic").click();
  await expect(page.getByTestId("tige-output")).toContainText("fAUC/MIC=");
  await page.getByTestId("tige-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Tigecycline PK/PD,Value");
});
