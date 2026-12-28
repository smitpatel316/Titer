import { expect, test } from "./fixtures";
test("SdspageGelCastingDialog switches tabs, validates %T, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/sdspage-gel-casting.html");
  await expect(page.getByTestId("sds-output")).toContainText("Acrylamide=", { timeout: 25_000 });
  await page.getByTestId("sds-pct").fill("25");
  await expect(page.getByTestId("sds-error")).toBeVisible();
  await page.getByTestId("sds-tab-target-kda-selector").click();
  await expect(page.getByTestId("sds-output")).toContainText("Tris-Glycine");
  await page.getByTestId("sds-tab-gradient-gel-solutions").click();
  await expect(page.getByTestId("sds-output")).toContainText("Sucrose=");
  await page.getByTestId("sds-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Chamber Solution,Value");
});