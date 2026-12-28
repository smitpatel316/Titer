import { expect, test } from "./fixtures";
test("AllostericTernModulatorDialog switches tabs, validates alpha, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/allosteric-tern-modulator.html");
  await expect(page.getByTestId("atcm-output")).toContainText("Kd'=", { timeout: 25_000 });
  await page.getByTestId("atcm-alpha").fill("-2");
  await expect(page.getByTestId("atcm-error")).toBeVisible();
  await page.getByTestId("atcm-tab-schild-ceiling-alpha").click();
  await expect(page.getByTestId("atcm-output")).toContainText("DRmax=");
  await page.getByTestId("atcm-tab-allosteric-efficacy-ab").click();
  await expect(page.getByTestId("atcm-output")).toContainText("αβ=");
  await page.getByTestId("atcm-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Operational Efficacy (αβ),Value");
});