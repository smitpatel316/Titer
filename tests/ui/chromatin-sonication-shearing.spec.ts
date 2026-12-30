import { expect, test } from "./fixtures";
test("ChromatinSonicationShearingDialog switches tabs, validates cycles, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/chromatin-sonication-shearing.html");
  await expect(page.getByTestId("son-output")).toContainText("Energy=4500 J", { timeout: 25_000 });
  await page.getByTestId("son-cycles").fill("0");
  await expect(page.getByTestId("son-error")).toBeVisible();
  await page.getByTestId("son-tab-chromatin-input-scale").click();
  await expect(page.getByTestId("son-output")).toContainText("Lysis=500 µL");
  await page.getByTestId("son-tab-shearing-yield-check").click();
  await expect(page.getByTestId("son-output")).toContainText("Recovery=50.0%");
  await page.getByTestId("son-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Shearing Recovery QC,Value");
});
