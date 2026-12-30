import { expect, test } from "./fixtures";
test("IsothermalLampPrimerMixDialog switches tabs, validates reactions, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/isothermal-lamp-primer-mix.html");
  await expect(page.getByTestId("lamp-output")).toContainText("FIP/BIP=4.4 µL", { timeout: 25_000 });
  await page.getByTestId("lamp-n").fill("0");
  await expect(page.getByTestId("lamp-error")).toBeVisible();
  await page.getByTestId("lamp-n").fill("10");
  await page.getByTestId("lamp-tab-lamp-bst-reaction-setup").click();
  await expect(page.getByTestId("lamp-output")).toContainText("Total=275.0 µL");
  await page.getByTestId("lamp-tab-lamp-colorimetric-lod").click();
  await expect(page.getByTestId("lamp-output")).toContainText("Dil=");
  await page.getByTestId("lamp-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("LAMP Colorimetric LOD Dilution,Value");
});
