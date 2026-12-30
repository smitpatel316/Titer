import { expect, test } from "./fixtures";
test("BartelsRankRandomnessPanel computes RVN & p, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/bartels-rank-randomness.html");
  await expect(page.getByTestId("bartels-output")).toContainText("RVN=", { timeout: 25_000 });
  await page.getByTestId("bartels-input").fill("1 2 3");
  await expect(page.getByTestId("bartels-error")).toBeVisible();
  await page.getByTestId("bartels-input").fill("1 2 3 4 5 6 7 8 9 10");
  await expect(page.getByTestId("bartels-output")).toContainText("p=");
  await page.getByTestId("bartels-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Bartels Rank Randomness,Value,Note");
});
