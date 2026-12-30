import { expect, test } from "./fixtures";
test("KullbackLeiblerDiscretePanel computes KL/J, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/kullback-leibler-discrete.html");
  await expect(page.getByTestId("kl-output")).toContainText("KL=", { timeout: 25_000 });
  await page.getByTestId("kl-input").fill("0 1\n1 1");
  await expect(page.getByTestId("kl-error")).toBeVisible();
  await page.getByTestId("kl-input").fill("10 20 30 40\n40 30 20 10");
  await expect(page.getByTestId("kl-output")).toContainText("J=");
  await page.getByTestId("kl-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("KL Divergence Metric,Value,Notes");
});
