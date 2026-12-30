import { expect, test } from "./fixtures";
test("RibosomeProfilingRpkmDialog switches tabs, validates RPF, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/ribosome-profiling-rpkm.html");
  await expect(page.getByTestId("ribo-output")).toContainText("TE=3.00", { timeout: 25_000 });
  await page.getByTestId("ribo-rpf").fill("0");
  await expect(page.getByTestId("ribo-error")).toBeVisible();
  await page.getByTestId("ribo-rpf").fill("120");
  await page.getByTestId("ribo-tab-ribo-footprint-rnase-digest").click();
  await expect(page.getByTestId("ribo-output")).toContainText("RNase=15.0 U");
  await page.getByTestId("ribo-tab-ribo-sucrose-gradient-prep").click();
  await expect(page.getByTestId("ribo-output")).toContainText("Sucrose=15.0 g");
  await page.getByTestId("ribo-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("30% Sucrose Cushion/Gradient,Value");
});
