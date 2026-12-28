import { expect, test } from "./fixtures";
test("ZeroTruncatedPoissonPanel computes MLE/Chao1, validates counts, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/zero-truncated-poisson.html");
  await expect(page.getByTestId("ztp-output")).toContainText("λ̂:", { timeout: 25_000 });
  await page.getByTestId("ztp-input").fill("0, 1, 2");
  await expect(page.getByTestId("ztp-error")).toBeVisible();
  await page.getByTestId("ztp-input").fill("1, 2, 2, 3, 1, 4");
  await page.getByTestId("ztp-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Note");
});