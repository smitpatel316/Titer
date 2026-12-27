import { expect, test } from "./fixtures";

test("WeightedKappaPanel switches weighting, handles paradox matrix, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/weighted-kappa.html");
  const kQuad = await page.getByTestId("wk-kappa").textContent({ timeout: 25_000 });
  const kQuadNum = Number(kQuad);
  expect(kQuadNum).toBeGreaterThan(0.8);

  await page.getByTestId("wk-weight-select").selectOption("linear");
  const kLinNum = Number(await page.getByTestId("wk-kappa").textContent());
  expect(kLinNum).toBeLessThan(kQuadNum);

  await page.getByTestId("wk-weight-select").selectOption("unweighted");
  const kUnwNum = Number(await page.getByTestId("wk-kappa").textContent());
  expect(kUnwNum).toBeLessThan(kLinNum);

  await page.getByTestId("wk-matrix-input").fill("90, 5\n5, 0");
  await expect(page.getByTestId("wk-gwet")).toHaveText("0.890");
  await expect(page.getByTestId("wk-pabak")).toHaveText("0.800");
  await expect(page.getByTestId("wk-grade")).toHaveText("Poor");

  await page.getByTestId("wk-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});
