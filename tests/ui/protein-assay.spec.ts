import { expect, test } from "./fixtures";

test("ProteinAssayDialog fits linear/quadratic curves, flags above-range, and emits table", async ({ page }) => {
  await page.goto("/tests/ui/protein-assay.html");
  await expect(page.getByTestId("pa-r2")).toHaveText("1.00000", { timeout: 25_000 });
  await expect(page.getByTestId("pa-row-Lysate-A")).toContainText("750.0");
  await expect(page.getByTestId("pa-row-Lysate-B")).toContainText("above-range");

  await page.getByTestId("pa-model-quadratic").click();
  await expect(page.getByTestId("pa-eq")).toContainText("x²");

  await expect(page.getByTestId("pa-create-table")).toBeDisabled();
  const input = page.getByTestId("pa-standards-input");
  await input.fill(`${await input.inputValue()}\n`);
  await page.getByTestId("pa-create-table").click();
  await expect(page.locator("#created")).toHaveText(
    "Sample,Raw OD,Net OD,Interp Conc,Dilution,Final Conc,Flag",
  );
});
