import { expect, test } from "./fixtures";
test("SensitivityEvalueBiasPanel switches tabs, validates RR, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/sensitivity-evalue-bias.html");
  await expect(page.getByTestId("ev-output")).toContainText("E-value:", { timeout: 25_000 });
  await page.getByTestId("ev-tab-smd-hr-evalue").click();
  await expect(page.getByTestId("ev-output")).toContainText("RR≈");
  await page.getByTestId("ev-tab-rr-evalue").click();
  await page.getByTestId("ev-rr").fill("-1");
  await expect(page.getByTestId("ev-error")).toBeVisible();
  await page.getByTestId("ev-rr").fill("2.5");
  await page.getByTestId("ev-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Note");
});