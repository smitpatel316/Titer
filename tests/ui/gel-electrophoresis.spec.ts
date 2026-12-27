import { expect, test } from "./fixtures";

test("GelElectrophoresisDialog predicts ladder MW and computes gel recipes", async ({ page }) => {
  await page.goto("/tests/ui/gel-electrophoresis.html");
  await expect(page.getByTestId("ge-pred")).toHaveText("35.4 kDa", { timeout: 25_000 });

  await page.getByTestId("ge-tab-sds").click();
  await expect(page.getByTestId("ge-acryl")).toHaveText("3.33 mL");

  await page.getByTestId("ge-create-table").click();
  await expect(page.locator("#created")).toHaveText("Component,Volume,Units");

  await page.getByTestId("ge-tab-agarose").click();
  await expect(page.getByTestId("ge-agarose")).toHaveText("0.50 g");
});
