import { expect, test } from "./fixtures";
test("BruSeqPulseDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/bru-seq-pulse.html");
  await expect(page.getByTestId("bru-output")).toContainText("BrU=200 µL", { timeout: 25_000 });
  await page.getByTestId("bru-ml").fill("0");
  await expect(page.getByTestId("bru-error")).toBeVisible();
  await page.getByTestId("bru-ml").fill("10");
  await page.getByTestId("bru-tab-bru-bead-capture").click();
  await expect(page.getByTestId("bru-output")).toContainText("Beads=500 µL");
  await page.getByTestId("bru-tab-bru-elongation-index").click();
  await expect(page.getByTestId("bru-output")).toContainText("Rate=2.00 kb/min");
  await page.getByTestId("bru-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Bru-seq Elongation,Value");
});
