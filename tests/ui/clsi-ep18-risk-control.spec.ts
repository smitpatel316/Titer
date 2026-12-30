import { expect, test } from "./fixtures";
test("ClsiEp18RiskControlPanel computes residual risk, validates severity, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep18-risk-control.html");
  await expect(page.getByTestId("ep18-output")).toContainText("R1=8.0", { timeout: 25_000 });
  await page.getByTestId("ep18-sev").fill("9");
  await expect(page.getByTestId("ep18-error")).toBeVisible();
  await page.getByTestId("ep18-sev").fill("4");
  await expect(page.getByTestId("ep18-output")).toContainText("Review / Mitigate");
  await page.getByTestId("ep18-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("CLSI EP18 Metric,Value,Assessment");
});
