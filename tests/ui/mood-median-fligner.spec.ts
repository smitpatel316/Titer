import { expect, test } from "./fixtures";
test("MoodMedianFlignerPanel computes Mood & FK, validates groups, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/mood-median-fligner.html");
  await expect(page.getByTestId("mf-output")).toContainText("FK χ²=", { timeout: 25_000 });
  await page.getByTestId("mf-input").fill("NaN: 1,2\nB: 3,4");
  await expect(page.getByTestId("mf-error")).toBeVisible();
  await page.getByTestId("mf-input").fill("A: 1,2,3\nB: 4,5,6");
  await page.getByTestId("mf-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Test / Group,Statistic / Above,p-value / Not Above");
});