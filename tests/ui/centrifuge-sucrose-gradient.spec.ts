import { expect, test } from "./fixtures";
test("CentrifugeSucroseGradientDialog switches tabs, validates pct, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/centrifuge-sucrose-gradient.html");
  await expect(page.getByTestId("grad-output")).toContainText("ρ:", { timeout: 25_000 });
  await page.getByTestId("grad-tab-cscl-ri").click();
  await expect(page.getByTestId("grad-output")).toContainText("ρ:");
  await page.getByTestId("grad-tab-k-factor-scale").click();
  await expect(page.getByTestId("grad-output")).toContainText("Target Time:");
  await page.getByTestId("grad-tab-sucrose-density").click();
  await page.getByTestId("grad-pct").fill("90");
  await expect(page.getByTestId("grad-error")).toBeVisible();
  await page.getByTestId("grad-pct").fill("20");
  await page.getByTestId("grad-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units / Note");
});
