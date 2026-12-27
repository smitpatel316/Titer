import { expect, test } from "./fixtures";

test("RadioisotopeDecayDialog computes decay, SI conversion, and specific activity", async ({ page }) => {
  await page.goto("/tests/ui/radioisotope-decay.html");
  await expect(page.getByTestId("rd-now")).toHaveText("5.00 mCi", { timeout: 25_000 });
  await expect(page.getByTestId("rd-pct")).toHaveText("50.0%");

  await page.getByTestId("rd-tab-conv").click();
  await expect(page.getByTestId("rd-mbq")).toHaveText("37.00 MBq");

  await page.getByTestId("rd-create-table").click();
  await expect(page.locator("#created")).toHaveText("Unit,Value");

  await page.getByTestId("rd-tab-sa").click();
  await expect(page.getByTestId("rd-molar")).toHaveText("20.00 µM");
});
