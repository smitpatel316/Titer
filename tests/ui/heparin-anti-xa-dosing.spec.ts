import { expect, test } from "./fixtures";
test("HeparinAntiXaDosingDialog switches tabs, validates weight, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/heparin-anti-xa-dosing.html");
  await expect(page.getByTestId("hep-output")).toContainText("Bolus=5600", { timeout: 25_000 });
  await page.getByTestId("hep-wt").fill("0");
  await expect(page.getByTestId("hep-error")).toBeVisible();
  await page.getByTestId("hep-wt").fill("70");
  await page.getByTestId("hep-tab-ufh-anti-xa-titration").click();
  await expect(page.getByTestId("hep-output")).toContainText("New=1400 U/h");
  await page.getByTestId("hep-tab-lmwh-enoxaparin-renal").click();
  await expect(page.getByTestId("hep-output")).toContainText("70 mg q24h");
  await page.getByTestId("hep-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Enoxaparin Therapeutic Dosing,Value");
});
