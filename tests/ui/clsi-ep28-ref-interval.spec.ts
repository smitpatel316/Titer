import { expect, test } from "./fixtures";
test("ClsiEp28RefIntervalPanel verifies reference limits, validates bounds, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep28-ref-interval.html");
  await expect(page.getByTestId("ep28-output")).toContainText("VERIFIED", { timeout: 25_000 });
  await page.getByTestId("ep28-low").fill("9");
  await expect(page.getByTestId("ep28-error")).toBeVisible();
  await page.getByTestId("ep28-low").fill("4.3");
  await expect(page.getByTestId("ep28-output")).toContainText("Outside=2/20");
  await page.getByTestId("ep28-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("EP28-A3c Metric,Value,Note");
});
