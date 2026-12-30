import { expect, test } from "./fixtures";
test("BartlettBoxMCovPanel computes M & p, validates groups, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/bartlett-box-m-cov.html");
  await expect(page.getByTestId("boxm-output")).toContainText("M=", { timeout: 25_000 });
  await page.getByTestId("boxm-input").fill("grp,x1,x2\nNaN,1,2\nA,2,3\nA,3,4\nB,1,2\nB,2,3\nB,3,4");
  await expect(page.getByTestId("boxm-error")).toBeVisible();
  await page.getByTestId("boxm-input").fill("grp,x1,x2\nA,1,2.1\nA,2.1,3.9\nA,3,6.2\nA,4.2,7.8\nB,1.2,2.4\nB,2,4.2\nB,3.1,5.9\nB,4,8.1");
  await page.getByTestId("boxm-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Detail");
});
