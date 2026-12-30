import { expect, test } from "./fixtures";
test("LigandEfficiencyMetricsDialog switches tabs, validates pIC50, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/ligand-efficiency-metrics.html");
  await expect(page.getByTestId("le-output")).toContainText("LE=", { timeout: 25_000 });
  await page.getByTestId("le-pic").fill("-1");
  await expect(page.getByTestId("le-error")).toBeVisible();
  await page.getByTestId("le-tab-lle-lipe-lelp").click();
  await expect(page.getByTestId("le-output")).toContainText("LLE=");
  await page.getByTestId("le-tab-fit-quality-fq").click();
  await expect(page.getByTestId("le-output")).toContainText("FQ=");
  await page.getByTestId("le-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Fit Quality (Reynolds),Value");
});
