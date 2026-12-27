import { expect, test } from "./fixtures";

test("MicrofluidicsRheologyDialog computes shear/Reynolds/Peclet, validates input, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/microfluidics-rheology-calc.html");
  await expect(page.getByTestId("mf-tau-dyn")).toHaveText("6.00 dyn/cm²", { timeout: 25_000 });
  await expect(page.getByTestId("mf-tau-pa")).toHaveText("0.600 Pa");

  await page.getByTestId("mf-flow-input").fill("");
  await expect(page.getByTestId("mf-error")).toBeVisible();

  await page.getByTestId("mf-flow-input").fill("60");
  await page.getByTestId("mf-tab-reynolds").click();
  await expect(page.getByTestId("mf-regime")).toHaveText("Laminar");

  await page.getByTestId("mf-tab-peclet").click();
  const pe = Number((await page.getByTestId("mf-peclet").textContent()) ?? "0");
  expect(pe).toBeGreaterThan(3600);

  await page.getByTestId("mf-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units");
});
