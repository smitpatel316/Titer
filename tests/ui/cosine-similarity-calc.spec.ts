import { expect, test } from "./fixtures";
test("CosineSimilarityCalcPanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cosine-similarity-calc.html");
  await expect(page.getByTestId("cos-output")).toContainText("cos=1.0000", { timeout: 25_000 });
  await page.getByTestId("cos-input").fill("0 0\n1 2");
  await expect(page.getByTestId("cos-error")).toBeVisible();
  await page.getByTestId("cos-input").fill("1 2 3\n2 4 6");
  await expect(page.getByTestId("cos-output")).toContainText("ang=0.0000");
  await page.getByTestId("cos-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Cosine Similarity Metric,Value,Notes");
});
