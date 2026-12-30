import { expect, test } from "./fixtures";
test("DamidSeqLaminaDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/damid-seq-lamina.html");
  await expect(page.getByTestId("dam-output")).toContainText("log2=2.00", { timeout: 25_000 });
  await page.getByTestId("dam-poi").fill("0");
  await expect(page.getByTestId("dam-error")).toBeVisible();
  await page.getByTestId("dam-poi").fill("40");
  await page.getByTestId("dam-tab-damid-gatc-density").click();
  await expect(page.getByTestId("dam-output")).toContainText("Spacing=250 bp");
  await page.getByTestId("dam-tab-damid-dpni-digest").click();
  await expect(page.getByTestId("dam-output")).toContainText("DpnI=2.2 µL");
  await page.getByTestId("dam-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("DpnI Digest Mix (1.1x),Volume");
});
