import { expect, test } from "./fixtures";
test("VanDerWaerdenRankPanel computes T1 & eps2, validates groups, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/van-der-waerden-rank.html");
  await expect(page.getByTestId("vdw-output")).toContainText("T₁=", { timeout: 25_000 });
  await page.getByTestId("vdw-input").fill("NaN: 1,2\nB: 3,4\nC: 5,6");
  await expect(page.getByTestId("vdw-error")).toBeVisible();
  await page.getByTestId("vdw-input").fill("A: 1,2,3\nB: 4,5,6\nC: 7,8,9");
  await page.getByTestId("vdw-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Test / Pair,Statistic,p-value / ε²");
});