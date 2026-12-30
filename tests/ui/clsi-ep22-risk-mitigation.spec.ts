import { expect, test } from "./fixtures";
test("ClsiEp22RiskMitigationPanel computes RPN reduction, validates severity, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep22-risk-mitigation.html");
  await expect(page.getByTestId("ep22-output")).toContainText("RPN=48→16", { timeout: 25_000 });
  await page.getByTestId("ep22-sev").fill("9");
  await expect(page.getByTestId("ep22-error")).toBeVisible();
  await page.getByTestId("ep22-sev").fill("4");
  await expect(page.getByTestId("ep22-output")).toContainText("ALARP");
  await page.getByTestId("ep22-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("CLSI EP22 / FMEA Metric,Value,Detail");
});
