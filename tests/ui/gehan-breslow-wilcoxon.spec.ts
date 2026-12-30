import { expect, test } from "./fixtures";
test("GehanBreslowWilcoxonPanel computes chi2/p, validates rows, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/gehan-breslow-wilcoxon.html");
  await expect(page.getByTestId("gb-output")).toContainText("χ²=", { timeout: 25_000 });
  await page.getByTestId("gb-input").fill("bad");
  await expect(page.getByTestId("gb-error")).toBeVisible();
  await page.getByTestId("gb-input").fill("2 1 0\n4 1 0\n5 1 0\n6 0 0\n8 1 1\n10 1 1\n12 0 1\n14 1 1");
  await expect(page.getByTestId("gb-output")).toContainText("p=");
  await page.getByTestId("gb-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Gehan-Breslow Metric,Value,Notes");
});
