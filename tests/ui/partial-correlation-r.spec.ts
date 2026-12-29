import { expect, test } from "./fixtures";
test("PartialCorrPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/partial-correlation-r.html");
  await expect(page.getByTestId("partcorr-output")).toContainText('partial r=', { timeout: 25_000 });
  await page.getByTestId("partcorr-input").fill('0.5,abc,0,103');
  await expect(page.getByTestId("partcorr-error")).toBeVisible();
  await page.getByTestId("partcorr-input").fill('0.5,0,0,103');
  await page.getByTestId("partcorr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Partial correlation r_xy.z,Value');
});
