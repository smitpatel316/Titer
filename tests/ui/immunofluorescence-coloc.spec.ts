import { expect, test } from "./fixtures";
test("ImmunofluorescenceColocDialog switches tabs, validates wavelength, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/immunofluorescence-coloc.html");
  await expect(page.getByTestId("ifcol-output")).toContainText("1AU=", { timeout: 25_000 });
  await page.getByTestId("ifcol-wl").fill("-10");
  await expect(page.getByTestId("ifcol-error")).toBeVisible();
  await page.getByTestId("ifcol-wl").fill("520");
  await page.getByTestId("ifcol-tab-nyquist-pixel-nm").click();
  await expect(page.getByTestId("ifcol-output")).toContainText("Pixel=");
  await page.getByTestId("ifcol-tab-manders-overlap").click();
  await expect(page.getByTestId("ifcol-output")).toContainText("M1=0.80");
  await page.getByTestId("ifcol-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Manders Colocalization,Value");
});
