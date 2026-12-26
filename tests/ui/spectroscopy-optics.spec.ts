import { expect, test } from "./fixtures";

test("SpectroscopyOpticsDialog computes FRET, microscopy limits, and DOL", async ({ page }) => {
  await page.goto("/tests/ui/spectroscopy-optics.html");
  await expect(page.getByTestId("so-fret-eff")).toHaveText("50.0%", { timeout: 25_000 });

  await page.getByTestId("so-tab-micro").click();
  await expect(page.getByTestId("so-abbe")).toHaveText("185.7 nm");

  await page.getByTestId("so-create-table").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Value,Units");

  await page.getByTestId("so-tab-dol").click();
  await expect(page.getByTestId("so-dol")).toHaveText("3.23");
});
