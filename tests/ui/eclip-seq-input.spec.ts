import { expect, test } from "./fixtures";
test("EclipSeqInputDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/eclip-seq-input.html");
  await expect(page.getByTestId("ec-output")).toContainText("Time=100 s", { timeout: 25_000 });
  await page.getByTestId("ec-dose").fill("0");
  await expect(page.getByTestId("ec-error")).toBeVisible();
  await page.getByTestId("ec-dose").fill("400");
  await page.getByTestId("ec-tab-eclip-input-split").click();
  await expect(page.getByTestId("ec-output")).toContainText("SM=20 µL");
  await page.getByTestId("ec-tab-eclip-enrich-fc").click();
  await expect(page.getByTestId("ec-output")).toContainText("log2FC=3.00");
  await page.getByTestId("ec-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("eCLIP Enrichment,Value");
});
