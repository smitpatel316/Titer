import { expect, test } from "./fixtures";
test("YeastTransformationLiacDialog switches tabs, validates rxns, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/yeast-transformation-liac.html");
  await expect(page.getByTestId("yeast-output")).toContainText("Total=", { timeout: 25_000 });
  await page.getByTestId("yeast-rxns").fill("0");
  await expect(page.getByTestId("yeast-error")).toBeVisible();
  await page.getByTestId("yeast-tab-od600-harvest-prep").click();
  await expect(page.getByTestId("yeast-output")).toContainText("Harvest=");
  await page.getByTestId("yeast-tab-cfu-efficiency-lib").click();
  await expect(page.getByTestId("yeast-output")).toContainText("Eff=");
  await page.getByTestId("yeast-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Transformation Efficiency,Value");
});