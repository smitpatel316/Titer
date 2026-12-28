import { expect, test } from "./fixtures";
test("SiegelTukeyAnsariPanel computes AB/ST/F, validates samples, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/siegel-tukey-ansari.html");
  await expect(page.getByTestId("sta-output")).toContainText("AB p=", { timeout: 25_000 });
  await page.getByTestId("sta-input").fill("1,2,3\n4,5,6");
  await expect(page.getByTestId("sta-error")).toBeVisible();
  await page.getByTestId("sta-input").fill("A: 9,10,10.1,10.2\nB: 7,12,8,13");
  await page.getByTestId("sta-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Test,Statistic / Z,Two-sided p");
});