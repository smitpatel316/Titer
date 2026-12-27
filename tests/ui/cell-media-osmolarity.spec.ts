import { expect, test } from "./fixtures";

test("CellMediaOsmolarityDialog computes osmolarity, 2x cryo mix, and incubator gas", async ({ page }) => {
  await page.goto("/tests/ui/cell-media-osmolarity.html");
  await expect(page.getByTestId("cm-osm")).toHaveText("300.0 mOsm/L", { timeout: 25_000 });

  await page.getByTestId("cm-tab-cryo").click();
  await expect(page.getByTestId("cm-dmso")).toHaveText("1.00 mL");

  await page.getByTestId("cm-create-table").click();
  await expect(page.locator("#created")).toHaveText("Component,Volume (mL),Mix %");

  await page.getByTestId("cm-tab-gas").click();
  await expect(page.getByTestId("cm-pco2")).toHaveText("35.7 mmHg");
});
