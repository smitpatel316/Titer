import { expect, test } from "./fixtures";

test("MassSpecIsotopesDialog computes exact mass, adducts, isotopes, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/mass-spec-isotopes.html");
  await expect(page.getByTestId("msi-mass")).toHaveText("194.0804 Da", { timeout: 25_000 });
  await expect(page.getByTestId("msi-dbe")).toHaveText("6.0");

  await page.getByTestId("msi-tab-adducts").click();
  await expect(page.getByTestId("msi-mh-pos")).toHaveText("195.0877");

  await page.getByTestId("msi-tab-isotopes").click();
  await page.getByTestId("msi-formula-input").fill("C6H5Cl");
  const m2 = Number(((await page.getByTestId("msi-m2").textContent()) ?? "").replace("%", ""));
  expect(m2).toBeGreaterThan(31);

  await page.getByTestId("msi-formula-input").fill("");
  await expect(page.getByTestId("msi-error")).toBeVisible();

  await page.getByTestId("msi-formula-input").fill("C8H10N4O2");
  await page.getByTestId("msi-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Peak,Relative Mass (Da),Rel. Intensity (M=100%)");
});
