import { expect, test } from "./fixtures";

test("ProteinStabilityArrheniusDialog computes Arrhenius, Gibbs-Helmholtz, Q10, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/protein-stability-arrhenius.html");
  const afText = await page.getByTestId("stab-af").textContent({ timeout: 25_000 });
  const af = Number((afText ?? "").replace("×", ""));
  expect(af).toBeGreaterThan(10);

  await page.getByTestId("stab-ea").fill("0");
  await expect(page.getByTestId("stab-error")).toBeVisible();
  await page.getByTestId("stab-ea").fill("80");

  await page.getByTestId("stab-tab-gibbs").click();
  await page.getByTestId("stab-temp-g").fill("65");
  await expect(page.getByTestId("stab-dg")).toHaveText("0.00 kJ/mol");
  await expect(page.getByTestId("stab-folded")).toHaveText("0.5000");

  await page.getByTestId("stab-tab-q10").click();
  await expect(page.getByTestId("stab-q10-af")).toHaveText("4.00×");
  await expect(page.getByTestId("stab-q10-life")).toHaveText("360.0 days");
  await page.getByTestId("stab-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units");
});
