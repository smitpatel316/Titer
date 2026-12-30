import { expect, test } from "./fixtures";
test("SirnaKnockdownTransfectDialog switches tabs, validates nM, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/sirna-knockdown-transfect.html");
  await expect(page.getByTestId("sirna-output")).toContainText("Stock=", { timeout: 25_000 });
  await page.getByTestId("sirna-nm").fill("-5");
  await expect(page.getByTestId("sirna-error")).toBeVisible();
  await page.getByTestId("sirna-tab-lipid-rna-ratio-prep").click();
  await expect(page.getByTestId("sirna-output")).toContainText("Lipid=");
  await page.getByTestId("sirna-tab-knockdown-pct-ddct").click();
  await expect(page.getByTestId("sirna-output")).toContainText("KD=");
  await page.getByTestId("sirna-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("siRNA Knockdown (ΔΔCt),Value");
});
