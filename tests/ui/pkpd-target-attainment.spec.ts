import { expect, test } from "./fixtures";
test("PkpdTargetDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/pkpd-target-attainment.html");
  await expect(page.getByTestId("pkpd-output")).toContainText('Band:', { timeout: 25_000 });
  await page.getByTestId("pkpd-input-0").fill('-1');
  await expect(page.getByTestId("pkpd-error")).toBeVisible();
  await page.getByTestId("pkpd-input-0").fill("60");
  await page.getByTestId("pkpd-tab-auc-mic").click();
  await expect(page.getByTestId("pkpd-output")).toContainText('Band:');
  await page.getByTestId("pkpd-tab-cmax-mic").click();
  await expect(page.getByTestId("pkpd-output")).toContainText('Band:');
  await page.getByTestId("pkpd-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('PK/PD Cmax/MIC,Value');
});
