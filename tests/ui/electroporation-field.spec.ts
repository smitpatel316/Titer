import { expect, test } from "./fixtures";

test("ElectroporationFieldDialog switches tabs, validates gap, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/electroporation-field.html");
  await expect(page.getByTestId("electro-output")).toContainText("18.0 kV/cm", { timeout: 25_000 });

  await page.getByTestId("electro-tab-energy").click();
  await expect(page.getByTestId("electro-output")).toContainText("Moderate");

  await page.getByTestId("electro-tab-cuvette-scale").click();
  await expect(page.getByTestId("electro-output")).toContainText("3600 V");

  await page.getByTestId("electro-tab-field-tau").click();
  await page.getByTestId("electro-gap").fill("0");
  await expect(page.getByTestId("electro-error")).toBeVisible();
  await page.getByTestId("electro-gap").fill("1");

  await page.getByTestId("electro-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units");
});
