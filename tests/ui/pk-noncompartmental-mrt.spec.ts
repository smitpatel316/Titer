import { expect, test } from "./fixtures";
test("PkNoncompartmentalMrtDialog switches tabs, flags QC failure, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/pk-noncompartmental-mrt.html");
  await expect(page.getByTestId("nca-output")).toContainText("AUC∞=", { timeout: 25_000 });
  await page.getByTestId("nca-tab-nca-steady-state").click();
  await expect(page.getByTestId("nca-output")).toContainText("Cavg=");
  await page.getByTestId("nca-tab-nca-extrap-qc").click();
  await page.getByTestId("nca-extrap").fill("25");
  await expect(page.getByTestId("nca-output")).toContainText("FAIL");
  await page.getByTestId("nca-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("QC Criterion,Value,Status");
});