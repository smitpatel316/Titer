import { expect, test } from "./fixtures";

test("OsmoticPumpDosingDialog computes fill conc, Css & thermal shift, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/osmotic-pump-dosing-calc.html");
  await expect(page.getByTestId("op-conc")).toContainText("mg/mL", { timeout: 25_000 });

  await page.getByTestId("op-npumps").fill("2.5");
  await expect(page.getByTestId("op-error")).toBeVisible();
  await page.getByTestId("op-npumps").fill("10");

  await page.getByTestId("op-tab-steady-state").click();
  await expect(page.getByTestId("op-css")).toContainText("ng/mL");

  await page.getByTestId("op-tab-stability").click();
  await expect(page.getByTestId("op-adj")).toContainText("µL/h");
  await page.getByTestId("op-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units");
});
