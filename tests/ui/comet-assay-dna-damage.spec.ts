import { expect, test } from "./fixtures";
test("CometAssayDnaDamageDialog switches tabs, validates tail, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/comet-assay-dna-damage.html");
  await expect(page.getByTestId("comet-output")).toContainText("TailDNA=25.0%", { timeout: 25_000 });
  await page.getByTestId("comet-tail").fill("-10");
  await expect(page.getByTestId("comet-error")).toBeVisible();
  await page.getByTestId("comet-tail").fill("250");
  await page.getByTestId("comet-tab-olive-tail-moment").click();
  await expect(page.getByTestId("comet-output")).toContainText("OTM=8.00 µm");
  await page.getByTestId("comet-tab-comet-migration-index").click();
  await expect(page.getByTestId("comet-output")).toContainText("NetTail=35.0 µm");
  await page.getByTestId("comet-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Comet Migration Index,Value");
});
