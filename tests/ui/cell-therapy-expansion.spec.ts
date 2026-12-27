import { expect, test } from "./fixtures";

test("CellTherapyExpansionDialog computes growth, CAR-T dose, E:T, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/cell-therapy-expansion.html");
  await expect(page.getByTestId("ct-pd")).toHaveText("3.00", { timeout: 25_000 });
  await expect(page.getByTestId("ct-td")).toHaveText("24.0 h");

  await page.getByTestId("ct-final").fill("5e5");
  await expect(page.getByTestId("ct-error")).toBeVisible();
  await page.getByTestId("ct-final").fill("8e6");

  await page.getByTestId("ct-tab-dose").click();
  await expect(page.getByTestId("ct-doses")).toHaveText("1.43");

  await page.getByTestId("ct-tab-et").click();
  await expect(page.getByTestId("ct-et-vol")).toHaveText("50.0 µL");
  await page.getByTestId("ct-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units");
});
