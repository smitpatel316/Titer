import { expect, test } from "./fixtures";
test("MeasurementUncertaintyGumPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/measurement-uncertainty-gum.html");
  await expect(page.getByTestId("gum-output")).toContainText('uc=', { timeout: 25_000 });
  await page.getByTestId("gum-input").fill('repeatability,abc');
  await expect(page.getByTestId("gum-error")).toBeVisible();
  await page.getByTestId("gum-input").fill('repeatability,0.3\ncalibration,0.4');
  await page.getByTestId("gum-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('GUM uncertainty budget,Value');
});
