import { expect, test } from "./fixtures";
test("OBrienRankSumPanel computes rank-sum t/p, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/o-brien-rank-sum.html");
  await expect(page.getByTestId("ob-output")).toContainText("t=", { timeout: 25_000 });
  await page.getByTestId("ob-input").fill("0 1 2");
  await expect(page.getByTestId("ob-error")).toBeVisible();
  await page.getByTestId("ob-input").fill("0 1 2\n0 2 1\n0 3 3\n0 2 2\n1 10 12\n1 11 10\n1 9 13\n1 12 11");
  await expect(page.getByTestId("ob-output")).toContainText("p=");
  await page.getByTestId("ob-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("O'Brien Rank-Sum Metric,Value,Note");
});
