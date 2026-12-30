import { expect, test } from "./fixtures";
test("RenyiEntropyDiscretePanel computes H2/Hill, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/renyi-entropy-discrete.html");
  await expect(page.getByTestId("ren-output")).toContainText("H2=", { timeout: 25_000 });
  await page.getByTestId("ren-input").fill("-1 2");
  await expect(page.getByTestId("ren-error")).toBeVisible();
  await page.getByTestId("ren-input").fill("10 20 30 40");
  await expect(page.getByTestId("ren-output")).toContainText("Hill=");
  await page.getByTestId("ren-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Rényi Entropy Metric,Value,Notes");
});
