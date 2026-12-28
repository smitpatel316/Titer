import { expect, test } from "./fixtures";
test("DissolutionF2WeibullDialog switches tabs, validates solubility, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/dissolution-f2-weibull.html");
  await expect(page.getByTestId("diss-output")).toContainText("SIMILAR", { timeout: 25_000 });
  await page.getByTestId("diss-tab-peppas-release-kinetics").click();
  await expect(page.getByTestId("diss-output")).toContainText("n=");
  await page.getByTestId("diss-tab-bcs-dose-number").click();
  await expect(page.getByTestId("diss-output")).toContainText("Class II");
  await page.getByTestId("diss-sol").fill("-1");
  await expect(page.getByTestId("diss-error")).toBeVisible();
  await page.getByTestId("diss-sol").fill("0.2");
  await page.getByTestId("diss-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("BCS Metric,Value");
});