import { expect, test } from "./fixtures";

test("SpectralFlowPanelDialog computes SI, SSM, master mix, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/spectral-flow-panel-calc.html");
  await expect(page.getByTestId("sf-si")).toHaveText("50.0", { timeout: 25_000 });
  await expect(page.getByTestId("sf-grade")).toHaveText("Excellent");

  await page.getByTestId("sf-rsd-neg").fill("0");
  await expect(page.getByTestId("sf-error")).toBeVisible();
  await page.getByTestId("sf-rsd-neg").fill("100");

  await page.getByTestId("sf-tab-ssm").click();
  await expect(page.getByTestId("sf-spill")).toHaveText("15.0%");
  await expect(page.getByTestId("sf-ssm")).toHaveText("4.00");

  await page.getByTestId("sf-tab-mix").click();
  await expect(page.getByTestId("sf-ab-vol")).toHaveText("55.0 µL");
  await page.getByTestId("sf-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Component,Per Test (µL),Total (11.0×, µL)");
});
