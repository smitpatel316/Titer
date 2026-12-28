import { expect, test } from "./fixtures";
test("BlandAltmanReplicatesPanel computes LoA/RC, validates rows, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/bland-altman-replicates.html");
  await expect(page.getByTestId("bar-output")).toContainText("LoA:", { timeout: 25_000 });
  await page.getByTestId("bar-input").fill("NaN,1,1\nS2,2,2\nS3,3,3\nS4,4,4");
  await expect(page.getByTestId("bar-error")).toBeVisible();
  await page.getByTestId("bar-input").fill("S1,10.2,10.0\nS1,10.4,10.1\nS2,15.1,14.8\nS2,15.3,15.0\nS3,20.0,19.7");
  await page.getByTestId("bar-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Note");
});