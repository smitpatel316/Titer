import { expect, test } from "./fixtures";

test("ThermalShiftDsfDialog fits Boltzmann Tm, computes delta Tm & van 't Hoff, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/thermal-shift-dsf-calc.html");
  await expect(page.getByTestId("dsf-tm")).toContainText("55.0", { timeout: 25_000 });

  await page.getByTestId("dsf-tab-delta-tm").click();
  await expect(page.getByTestId("dsf-dtm")).toHaveText("+5.5 °C");
  await page.getByTestId("dsf-conc").fill("0");
  await expect(page.getByTestId("dsf-error")).toBeVisible();
  await page.getByTestId("dsf-conc").fill("10");

  await page.getByTestId("dsf-tab-vanthoff").click();
  await expect(page.getByTestId("dsf-dh")).toContainText("kJ/mol");
  await page.getByTestId("dsf-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Thermodynamic Quantity,Value,Units");
});
