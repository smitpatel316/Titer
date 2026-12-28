import { expect, test } from "./fixtures";
test("TargetEngagementRoPkDialog switches tabs, validates conc, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/target-engagement-ro-pk.html");
  await expect(page.getByTestId("ro-output")).toContainText("RO=", { timeout: 25_000 });
  await page.getByTestId("ro-cu").fill("-5");
  await expect(page.getByTestId("ro-error")).toBeVisible();
  await page.getByTestId("ro-tab-cavg-to-ro-target").click();
  await expect(page.getByTestId("ro-output")).toContainText("C_total=");
  await page.getByTestId("ro-tab-biomarker-imax-shift").click();
  await expect(page.getByTestId("ro-output")).toContainText("Inhib=");
  await page.getByTestId("ro-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Biomarker Suppression,Value");
});