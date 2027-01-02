import { expect, test } from "./fixtures";

test("MeglumineAntimoniatePkDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/meglumine-antimoniate-pk.html");
  await expect(page.getByTestId("ma-output")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("ma-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("ma-tab-ma-qtc-gate").click();
  await page.getByLabel("QTcF (ms)").fill("515");
  await expect(page.getByTestId("ma-output")).toContainText("HOLD");
  await page.getByTestId("ma-tab-ma-organ-gate").click();
  await page.getByLabel("CrCl (mL/min)").fill("-1");
  await expect(page.getByTestId("ma-error")).toBeVisible();
});
