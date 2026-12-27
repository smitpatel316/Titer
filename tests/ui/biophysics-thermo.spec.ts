import { expect, test } from "./fixtures";

test("BiophysicsThermoDialog computes Arrhenius Ea, van 't Hoff ΔH°, and GHK Vm", async ({ page }) => {
  await page.goto("/tests/ui/biophysics-thermo.html");
  await expect(page.getByTestId("bt-ea")).toHaveText("50.00 kJ/mol", { timeout: 25_000 });

  await page.getByTestId("bt-tab-vh").click();
  await expect(page.getByTestId("bt-dh")).toHaveText("-40.00 kJ/mol");

  await page.getByTestId("bt-create-table").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Value,Units");

  await page.getByTestId("bt-tab-ghk").click();
  await expect(page.getByTestId("bt-vm")).toHaveText("-74.7 mV");
});
