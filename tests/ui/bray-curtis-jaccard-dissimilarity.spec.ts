import { expect, test } from "./fixtures";
test("BrayCurtisJaccardPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/bray-curtis-jaccard-dissimilarity.html");
  await expect(page.getByTestId("braycurtis-output")).toContainText('Bray-Curtis=', { timeout: 25_000 });
  await page.getByTestId("braycurtis-input").fill('A: 1,2\nB: 3');
  await expect(page.getByTestId("braycurtis-error")).toBeVisible();
  await page.getByTestId("braycurtis-input").fill('A: 10,0,5\nB: 5,5,5');
  await page.getByTestId("braycurtis-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Community dissimilarity,Value');
});
