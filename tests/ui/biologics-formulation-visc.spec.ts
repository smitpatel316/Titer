import { expect, test } from "./fixtures";
test("BiologicsFormulationViscDialog switches tabs, validates viscosity, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/biologics-formulation-visc.html");
  await expect(page.getByTestId("visc-output")).toContainText("Force:", { timeout: 25_000 });
  await page.getByTestId("visc-tab-ross-minton-visc").click();
  await expect(page.getByTestId("visc-output")).toContainText("Viscosity:");
  await page.getByTestId("visc-tab-injectable-dose-vol").click();
  await expect(page.getByTestId("visc-output")).toContainText("Sites:");
  await page.getByTestId("visc-tab-syringe-glide-force").click();
  await page.getByTestId("visc-mu").fill("-1");
  await expect(page.getByTestId("visc-error")).toBeVisible();
  await page.getByTestId("visc-mu").fill("10");
  await page.getByTestId("visc-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Value");
});