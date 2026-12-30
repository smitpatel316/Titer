import { expect, test } from "./fixtures";
test("MedipSeqIpDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/medip-seq-ip.html");
  await expect(page.getByTestId("medip-output")).toContainText("Ab=1.0 µL", { timeout: 25_000 });
  await page.getByTestId("medip-dna").fill("0");
  await expect(page.getByTestId("medip-error")).toBeVisible();
  await page.getByTestId("medip-dna").fill("1");
  await page.getByTestId("medip-tab-medip-spike-enrichment").click();
  await expect(page.getByTestId("medip-output")).toContainText("Fold=80.0x");
  await page.getByTestId("medip-tab-medip-adapter-molar").click();
  await expect(page.getByTestId("medip-output")).toContainText("Adp=");
  await page.getByTestId("medip-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("MeDIP-seq Adapter Molarity,Value");
});
