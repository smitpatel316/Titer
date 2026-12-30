import { expect, test } from "./fixtures";
test("SouthernNorthernProbeDialog switches tabs, validates GC%, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/southern-northern-probe.html");
  await expect(page.getByTestId("snp-output")).toContainText("Tm=", { timeout: 25_000 });
  await page.getByTestId("snp-gc").fill("120");
  await expect(page.getByTestId("snp-error")).toBeVisible();
  await page.getByTestId("snp-gc").fill("50");
  await page.getByTestId("snp-tab-probe-specific-activity").click();
  await expect(page.getByTestId("snp-output")).toContainText("SA=");
  await page.getByTestId("snp-tab-hybridization-wash-ssc").click();
  await expect(page.getByTestId("snp-output")).toContainText("20×SSC=10.0 mL");
  await page.getByTestId("snp-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("SSC Wash Buffer Recipe,Volume (mL)");
});
