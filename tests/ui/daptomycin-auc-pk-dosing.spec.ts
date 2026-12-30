import { expect, test } from "./fixtures";
test("DaptomycinAucPkDosingDialog switches tabs, validates C1, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/daptomycin-auc-pk-dosing.html");
  await expect(page.getByTestId("dap-output")).toContainText("AUC/MIC=", { timeout: 25_000 });
  await page.getByTestId("dap-c1").fill("10");
  await expect(page.getByTestId("dap-error")).toBeVisible();
  await page.getByTestId("dap-c1").fill("60");
  await page.getByTestId("dap-tab-daptomycin-weight-dose").click();
  await expect(page.getByTestId("dap-output")).toContainText("Dose=560 mg");
  await page.getByTestId("dap-tab-daptomycin-cmin-cpk").click();
  await expect(page.getByTestId("dap-output")).toContainText("Elevated CPK Risk");
  await page.getByTestId("dap-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Daptomycin Myopathy Watch,Value");
});
