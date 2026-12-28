import { expect, test } from "./fixtures";

test("FormulationTonicityOsmolDialog switches tabs, validates volume, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/formulation-tonicity-osmol.html");
  await expect(page.getByTestId("tonicity-output")).toContainText("0.70 g", { timeout: 25_000 });

  await page.getByTestId("tonicity-tab-freezing-point").click();
  await expect(page.getByTestId("tonicity-output")).toContainText("Adjust:");

  await page.getByTestId("tonicity-tab-excipient-osmol").click();
  await expect(page.getByTestId("tonicity-output")).toContainText("Isotonic");

  await page.getByTestId("tonicity-tab-nacl-equiv").click();
  await page.getByTestId("tonicity-vol").fill("0");
  await expect(page.getByTestId("tonicity-error")).toBeVisible();
  await page.getByTestId("tonicity-vol").fill("100");

  await page.getByTestId("tonicity-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Note");
});
