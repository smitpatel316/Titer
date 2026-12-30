import { expect, test } from "./fixtures";
test("FidaxomicinPkDosingDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/fidaxomicin-pk-dosing.html");
  await expect(page.getByTestId("fid-output")).toContainText("Tabs=20", { timeout: 25_000 });
  await page.getByTestId("fid-tab-fidaxo-course-tabs").click();
  await expect(page.getByTestId("fid-output")).toContainText("Tabs=20.0");
  await page.getByTestId("fid-days").fill("0");
  await expect(page.getByTestId("fid-error")).toBeVisible();
  await page.getByTestId("fid-days").fill("10");
  await page.getByTestId("fid-tab-fidaxo-fecal-mic").click();
  await expect(page.getByTestId("fid-output")).toContainText("Ratio=5600x");
  await page.getByTestId("fid-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Fidaxomicin Fecal/MIC,Value");
});
