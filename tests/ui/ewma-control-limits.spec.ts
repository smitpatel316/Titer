import { expect, test } from "./fixtures";
test("EwmaControlLimitsPanel detects OOC, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/ewma-control-limits.html");
  await expect(page.getByTestId("ewma-output")).toContainText("OOC=6", { timeout: 25_000 });
  await page.getByTestId("ewma-input").fill("10 11");
  await expect(page.getByTestId("ewma-error")).toBeVisible();
  await page.getByTestId("ewma-input").fill("10 10.2 10.5 11.2 12.8 14.5 15.0");
  await expect(page.getByTestId("ewma-output")).toContainText("z=");
  await page.getByTestId("ewma-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("EWMA Control Metric,Value,Parameters");
});
