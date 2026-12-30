import { expect, test } from "./fixtures";
test("PettittChangePointRankPanel computes t* & p, validates series, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/pettitt-change-point-rank.html");
  await expect(page.getByTestId("pettitt-output")).toContainText("t*=6", { timeout: 25_000 });
  await page.getByTestId("pettitt-input").fill("1 2 3");
  await expect(page.getByTestId("pettitt-error")).toBeVisible();
  await page.getByTestId("pettitt-input").fill("1 2 1 2 1 2 10 11 10 11 10 11");
  await expect(page.getByTestId("pettitt-output")).toContainText("K_T=36");
  await page.getByTestId("pettitt-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Pettitt Change-Point Metric,Value,Note");
});
