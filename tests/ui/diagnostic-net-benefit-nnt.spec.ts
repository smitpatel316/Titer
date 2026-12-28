import { expect, test } from "./fixtures";
test("DiagnosticNetBenefitNntPanel switches tabs, validates prevalence, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/diagnostic-net-benefit-nnt.html");
  await expect(page.getByTestId("nns-output")).toContainText("NNS:", { timeout: 25_000 });
  await page.getByTestId("nns-tab-threshold-utility").click();
  await expect(page.getByTestId("nns-output")).toContainText("NB:");
  await page.getByTestId("nns-prev").fill("1.5");
  await expect(page.getByTestId("nns-error")).toBeVisible();
  await page.getByTestId("nns-prev").fill("0.05");
  await page.getByTestId("nns-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value");
});