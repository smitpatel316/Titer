import { expect, test } from "./fixtures";
test("DurbinBibdRankPanel computes T1 & T2, validates BIBD, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/durbin-bibd-rank.html");
  await expect(page.getByTestId("durbin-output")).toContainText("T₁=", { timeout: 25_000 });
  await page.getByTestId("durbin-input").fill("block,trt,value\nNaN,A,1\nB1,B,2\nB1,C,3\nB2,A,1\nB2,B,2\nB2,C,3");
  await expect(page.getByTestId("durbin-error")).toBeVisible();
  await page.getByTestId("durbin-input").fill("block,trt,value\nB1,A,2\nB1,B,5\nB1,C,8\nB2,A,3\nB2,B,6\nB2,D,9\nB3,A,1\nB3,C,7\nB3,D,10\nB4,B,4\nB4,C,6\nB4,D,11");
  await page.getByTestId("durbin-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Test / Contrast,Statistic,p-value / Flag");
});