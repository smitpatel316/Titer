import { expect, test } from "./fixtures";
test("OchiaiSimilarityIndexPanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/ochiai-similarity-index.html");
  await expect(page.getByTestId("och-output")).toContainText("Och=0.667", { timeout: 25_000 });
  await page.getByTestId("och-input").fill("0 0\n1 1");
  await expect(page.getByTestId("och-error")).toBeVisible();
  await page.getByTestId("och-input").fill("1 1 0 1\n1 0 1 1");
  await expect(page.getByTestId("och-output")).toContainText("Jac=0.500");
  await page.getByTestId("och-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Ochiai Similarity Metric,Value,Notes");
});
