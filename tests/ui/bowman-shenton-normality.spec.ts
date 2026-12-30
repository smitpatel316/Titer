import { expect, test } from "./fixtures";
test("BowmanShentonNormalityPanel computes X2/p, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/bowman-shenton-normality.html");
  await expect(page.getByTestId("bs-output")).toContainText("X²=", { timeout: 25_000 });
  await page.getByTestId("bs-input").fill("1 2 3");
  await expect(page.getByTestId("bs-error")).toBeVisible();
  await page.getByTestId("bs-input").fill("1.2 1.8 2.1 2.0 2.3 1.9 2.2 2.4 1.7 2.5");
  await expect(page.getByTestId("bs-output")).toContainText("p=");
  await page.getByTestId("bs-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Bowman-Shenton Metric,Value,Notes");
});
