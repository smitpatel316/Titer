import { expect, test } from "./fixtures";
test("QuadeRankAncovaPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/quade-rank-ancova.html");
  await expect(page.getByTestId("quade-output")).toContainText('F=', { timeout: 25_000 });
  await page.getByTestId("quade-input").fill('A,1,2\nB,2,3');
  await expect(page.getByTestId("quade-error")).toBeVisible();
  await page.getByTestId("quade-input").fill('A,1,2.1\nA,2,3.0\nA,3,4.2\nA,4,5.1\nB,1,4.0\nB,2,5.2\nB,3,6.1\nB,4,7.3');
  await page.getByTestId("quade-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Quade rank ANCOVA,Value');
});
