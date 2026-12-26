import { expect, test } from "./fixtures";

test("OligoPcrDialog analyzes primers, converts mass/moles, and builds PCR master mix", async ({ page }) => {
  await page.goto("/tests/ui/oligo-pcr-calc.html");
  await expect(page.getByTestId("oligo-len")).toHaveText("20 nt", { timeout: 25_000 });
  await expect(page.getByTestId("oligo-gc")).toContainText("%");

  await page.getByTestId("op-tab-convert").click();
  await expect(page.getByTestId("conv-pmol")).toContainText("0.1515");

  await page.getByTestId("op-tab-pcr").click();
  await expect(page.getByTestId("pcr-total")).toContainText("275.00");
  await page.getByTestId("pcr-create-table").click();
  await expect(page.locator("#created")).toHaveText(
    "Component,Per Rxn (µL),Master Mix (11.0×, µL)",
  );
});
