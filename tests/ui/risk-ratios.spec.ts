import { expect, test } from "./fixtures";

test("RiskRatioPanel computes RR/OR/Fisher, corrects zero cell, and rejects negative input", async ({ page }) => {
  await page.goto("/tests/ui/risk-ratios.html");
  await expect(page.getByTestId("rr-rr")).toContainText("2.00", { timeout: 25_000 });
  await expect(page.getByTestId("rr-or")).toContainText("2.67");

  await page.getByTestId("rr-a").fill("4");
  await page.getByTestId("rr-b").fill("0");
  await page.getByTestId("rr-c").fill("0");
  await page.getByTestId("rr-d").fill("4");
  await expect(page.getByTestId("rr-fisher")).toHaveText("0.0286");
  await expect(page.getByTestId("rr-or")).toContainText("81.00");

  await page.getByTestId("rr-a").fill("-2");
  await expect(page.getByTestId("rr-error")).toContainText("non-negative integers");
});
