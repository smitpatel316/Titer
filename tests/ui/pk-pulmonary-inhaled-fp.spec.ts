import { expect, test } from "./fixtures";
test("PkPulmonaryInhaledFpDialog switches tabs, validates FPF, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/pk-pulmonary-inhaled-fp.html");
  await expect(page.getByTestId("pulm-output")).toContainText("FPD=40.0", { timeout: 25_000 });
  await page.getByTestId("pulm-fpf").fill("120");
  await expect(page.getByTestId("pulm-error")).toBeVisible();
  await page.getByTestId("pulm-tab-lung-deposited-dose").click();
  await expect(page.getByTestId("pulm-output")).toContainText("LDD=30.0");
  await page.getByTestId("pulm-tab-pulmonary-absorption-split").click();
  await expect(page.getByTestId("pulm-output")).toContainText("Lung=");
  await page.getByTestId("pulm-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Pulmonary vs Oral Absorption,Value");
});
