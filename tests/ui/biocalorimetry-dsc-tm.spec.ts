import { expect, test } from "./fixtures";
test("BiocalorimetryDscTmDialog switches tabs, validates ΔH, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/biocalorimetry-dsc-tm.html");
  await expect(page.getByTestId("dsc-output")).toContainText("Ratio:", { timeout: 25_000 });
  await page.getByTestId("dsc-tab-gibbs-stability").click();
  await expect(page.getByTestId("dsc-output")).toContainText("T_s:");
  await page.getByTestId("dsc-tab-ligand-dtm-kd").click();
  await expect(page.getByTestId("dsc-output")).toContainText("pKd(Tm):");
  await page.getByTestId("dsc-tab-dsc-cooperativity").click();
  await page.getByTestId("dsc-dh").fill("0");
  await expect(page.getByTestId("dsc-error")).toBeVisible();
  await page.getByTestId("dsc-dh").fill("100");
  await page.getByTestId("dsc-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Value");
});