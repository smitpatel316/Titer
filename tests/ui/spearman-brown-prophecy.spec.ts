import { expect, test } from "./fixtures";
test("SpearmanBrownProphecyPanel predicts r_k & required k, validates r1, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/spearman-brown-prophecy.html");
  await expect(page.getByTestId("sb-output")).toContainText("r_k=", { timeout: 25_000 });
  await page.getByTestId("sb-r1").fill("1.5");
  await expect(page.getByTestId("sb-error")).toBeVisible();
  await page.getByTestId("sb-r1").fill("0.7");
  await page.getByTestId("sb-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value");
});