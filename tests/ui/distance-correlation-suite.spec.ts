import { expect, test } from "./fixtures";
test("DistanceCorrelationSuitePanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/distance-correlation-suite.html");
  await expect(page.getByTestId("dcor-output")).toContainText('dCor=', { timeout: 25_000 });
  await page.getByTestId("dcor-input").fill('1,NaN\n2,4\n3,6\n4,8\n5,10');
  await expect(page.getByTestId("dcor-error")).toBeVisible();
  await page.getByTestId("dcor-input").fill('1,2\n2,4\n3,6\n4,8\n5,10');
  await page.getByTestId("dcor-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Distance correlation,Value');
});
