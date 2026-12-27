import { expect, test } from "./fixtures";

test("PolynomialModelPanel selects Degree 2 via AICc and emits table", async ({ page }) => {
  await page.goto("/tests/ui/polynomial-model-select.html");
  await expect(page.getByTestId("pm-rec")).toHaveText("Degree 2", { timeout: 25_000 });
  const r2 = Number(await page.getByTestId("pm-r2").textContent());
  expect(r2).toBeGreaterThan(0.999);

  await page.getByTestId("pm-create-table").click();
  await expect(page.locator("#created")).toHaveText(
    "Degree,R²,Adj R²,RMSE,AICc,Akaike Weight,F vs Prev,p vs Prev",
  );
});
