import { expect, test } from "./fixtures";

test("ChromatographyQcDialog computes plates, tailing, resolution, and %RSD", async ({ page }) => {
  await page.goto("/tests/ui/chromatography-qc.html");
  await expect(page.getByTestId("cq-plates")).toHaveText("13850", { timeout: 25_000 });
  await expect(page.getByTestId("cq-tailing")).toHaveText("1.10");

  await page.getByTestId("cq-tab-res").click();
  await expect(page.getByTestId("cq-rs")).toHaveText("2.36");

  await page.getByTestId("cq-create-table").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units");

  await page.getByTestId("cq-tab-rsd").click();
  await expect(page.getByTestId("cq-rsd-status")).toHaveText("PASS");
});
