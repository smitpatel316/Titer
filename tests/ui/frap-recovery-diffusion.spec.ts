import { expect, test } from "./fixtures";
test("FrapRecoveryDiffusionDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/frap-recovery-diffusion.html");
  await expect(page.getByTestId("frap-output")).toContainText('D=', { timeout: 25_000 });
  await page.getByTestId("frap-input-0").fill('0');
  await expect(page.getByTestId("frap-error")).toBeVisible();
  await page.getByTestId("frap-input-0").fill("5");
  await page.getByTestId("frap-tab-mobile-fraction").click();
  await expect(page.getByTestId("frap-output")).toContainText('Mobile=');
  await page.getByTestId("frap-tab-recovery-curve").click();
  await expect(page.getByTestId("frap-output")).toContainText('F=');
  await page.getByTestId("frap-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('FRAP recovery curve,Value');
});
