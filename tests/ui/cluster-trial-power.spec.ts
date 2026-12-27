import { expect, test } from "./fixtures";

test("ClusterTrialPowerPanel switches all 3 tabs live and emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cluster-trial-power.html");
  await expect(page.getByTestId("ctp-deff")).toHaveText("2.20", { timeout: 25_000 });

  await page.getByTestId("ctp-tab-binary").click();
  await expect(page.getByTestId("ctp-bdeff")).toHaveText("2.20");

  await page.getByTestId("ctp-tab-stepped").click();
  await expect(page.getByTestId("ctp-sw-deff")).toHaveText("0.4000");

  await page.getByTestId("ctp-k-input").fill("");
  await expect(page.getByTestId("ctp-error")).toBeVisible();

  await page.getByTestId("ctp-k-input").fill("4");
  await page.getByTestId("ctp-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});
