import { expect, test } from "./fixtures";
test("MantelHaenszelRrPanel computes pooled RR & I2, validates strata, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/mantel-haenszel-rr.html");
  await expect(page.getByTestId("mhrr-output")).toContainText("RR=", { timeout: 25_000 });
  await page.getByTestId("mhrr-input").fill("NaN,1,2,3,4\nS2,1,2,3,4");
  await expect(page.getByTestId("mhrr-error")).toBeVisible();
  await page.getByTestId("mhrr-input").fill("S1,12,38,20,30\nS2,8,42,15,35");
  await page.getByTestId("mhrr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Estimate,95% CI / Detail");
});