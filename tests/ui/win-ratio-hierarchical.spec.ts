import { expect, test } from "./fixtures";
test("WinRatioHierarchicalPanel computes WR, validates arm, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/win-ratio-hierarchical.html");
  await expect(page.getByTestId("wr-output")).toContainText("WR:", { timeout: 25_000 });
  await page.getByTestId("wr-input").fill("X,10,1,5\nT,10,1,5\nC,10,1,5\nC,10,1,5");
  await expect(page.getByTestId("wr-error")).toBeVisible();
  await page.getByTestId("wr-input").fill("T,24,0,8\nT,20,0,7\nT,18,1,6\nC,10,1,4\nC,22,0,9\nC,8,1,2");
  await page.getByTestId("wr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Note");
});