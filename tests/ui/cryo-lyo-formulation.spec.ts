import { expect, test } from "./fixtures";

test("CryoLyoFormulationDialog computes freeze mix, lyo cake, thaw yield, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/cryo-lyo-formulation.html");
  await expect(page.getByTestId("cl-dmso-vol")).toHaveText("2.00 mL", { timeout: 25_000 });

  await page.getByTestId("cl-final-dmso").fill("55");
  await expect(page.getByTestId("cl-error")).toBeVisible();
  await page.getByTestId("cl-final-dmso").fill("10");

  await page.getByTestId("cl-tab-lyo").click();
  await expect(page.getByTestId("cl-solids")).toHaveText("100.0 mg");

  await page.getByTestId("cl-tab-thaw").click();
  await expect(page.getByTestId("cl-yield")).toHaveText("76.5%");
  await page.getByTestId("cl-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});
