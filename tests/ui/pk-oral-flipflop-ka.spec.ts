import { expect, test } from "./fixtures";
test("PkOralFlipflopKaDialog switches tabs, validates ka, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/pk-oral-flipflop-ka.html");
  await expect(page.getByTestId("oral-output")).toContainText("t_max=", { timeout: 25_000 });
  await page.getByTestId("oral-ka").fill("-1");
  await expect(page.getByTestId("oral-error")).toBeVisible();
  await page.getByTestId("oral-ka").fill("1.2");
  await page.getByTestId("oral-tab-oral-auc-clearance").click();
  await expect(page.getByTestId("oral-output")).toContainText("AUC=20.0");
  await page.getByTestId("oral-tab-absorption-lag-profile").click();
  await expect(page.getByTestId("oral-output")).toContainText("C(t)=");
  await page.getByTestId("oral-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Absorption-Lag Profile,Value");
});
