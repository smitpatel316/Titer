import { expect, test } from "./fixtures";
test("HmedipSeq5hmcDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/hmedip-seq-5hmc.html");
  await expect(page.getByTestId("hmed-output")).toContainText("Ab=3.0 µL", { timeout: 25_000 });
  await page.getByTestId("hmed-dna").fill("0");
  await expect(page.getByTestId("hmed-error")).toBeVisible();
  await page.getByTestId("hmed-dna").fill("2");
  await page.getByTestId("hmed-tab-hmedip-cross-reactivity").click();
  await expect(page.getByTestId("hmed-output")).toContainText("Ratio=100x");
  await page.getByTestId("hmed-tab-hmedip-shear-dilution").click();
  await expect(page.getByTestId("hmed-output")).toContainText("TE=110 µL");
  await page.getByTestId("hmed-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("hMeDIP-seq Shearing,Volume");
});
