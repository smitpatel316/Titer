import { expect, test } from "./fixtures";

test("ItcThermodynamicsDialog computes ΔG/ΔH/−TΔS, Wiseman c, dilution ratio, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/itc-thermodynamics-calc.html");
  await expect(page.getByTestId("itc-drive")).toHaveText("Enthalpy-driven", { timeout: 25_000 });

  await page.getByTestId("itc-kd").fill("0");
  await expect(page.getByTestId("itc-error")).toBeVisible();
  await page.getByTestId("itc-kd").fill("100");

  await page.getByTestId("itc-tab-wiseman").click();
  await expect(page.getByTestId("itc-c")).toHaveText("40.0");
  await expect(page.getByTestId("itc-cstatus")).toHaveText("Optimal (10–500)");

  await page.getByTestId("itc-tab-dilution").click();
  await expect(page.getByTestId("itc-ratio")).toHaveText("2.00");
  await page.getByTestId("itc-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units");
});
