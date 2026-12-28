import { expect, test } from "./fixtures";

test("CyclicVoltammetryDialog computes Randles-Sevcik, reversibility & Cottrell, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/cyclic-voltammetry-calc.html");
  await expect(page.getByTestId("cv-d")).toContainText("cm²/s", { timeout: 25_000 });

  await page.getByTestId("cv-n").fill("1.5");
  await expect(page.getByTestId("cv-error")).toBeVisible();
  await page.getByTestId("cv-n").fill("1");

  await page.getByTestId("cv-tab-reversibility").click();
  await expect(page.getByTestId("cv-verdict")).toHaveText("Reversible (Nernstian)");

  await page.getByTestId("cv-tab-cottrell").click();
  await expect(page.getByTestId("cv-cot-d")).toContainText("cm²/s");
  await page.getByTestId("cv-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units");
});
