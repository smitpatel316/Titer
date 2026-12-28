import { expect, test } from "./fixtures";
test("OligoDuplexGibbsDialog switches tabs, validates sequence, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/oligo-duplex-gibbs.html");
  await expect(page.getByTestId("oligo-gibbs-output")).toContainText("ΔG°₃₇:", { timeout: 25_000 });
  await page.getByTestId("oligo-gibbs-tab-salt-correction").click();
  await expect(page.getByTestId("oligo-gibbs-output")).toContainText("mixed");
  await page.getByTestId("oligo-gibbs-tab-extinction-260").click();
  await expect(page.getByTestId("oligo-gibbs-output")).toContainText("ε₂₆₀:");
  await page.getByTestId("oligo-gibbs-seq").fill("ATGX");
  await expect(page.getByTestId("oligo-gibbs-error")).toBeVisible();
  await page.getByTestId("oligo-gibbs-seq").fill("ATGCGTACGCAT");
  await page.getByTestId("oligo-gibbs-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Value");
});