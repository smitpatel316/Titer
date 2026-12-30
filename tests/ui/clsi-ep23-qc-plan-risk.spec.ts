import { expect, test } from "./fixtures";
test("ClsiEp23QcPlanRiskPanel computes sigma & E(Nuf), validates TEa, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep23-qc-plan-risk.html");
  await expect(page.getByTestId("ep23-output")).toContainText("σ=6.00", { timeout: 25_000 });
  await page.getByTestId("ep23-tea").fill("0");
  await expect(page.getByTestId("ep23-error")).toBeVisible();
  await page.getByTestId("ep23-tea").fill("10");
  await expect(page.getByTestId("ep23-output")).toContainText("E(Nuf)=5.56");
  await page.getByTestId("ep23-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("CLSI EP23 QC Risk Metric,Value,Note");
});
