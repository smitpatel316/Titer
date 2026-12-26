import { expect, test } from "./fixtures";

test("SerialDilutionDialog computes recipe, updates on dilution factor change, and emits XY table", async ({ page }) => {
  await page.goto("/tests/ui/serial-dilution.html");
  await expect(page.getByRole("heading", { name: "Serial Dilution Recipe Calculator" })).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("sd-row-D2")).toContainText("30");

  await page.getByTestId("sd-factor").fill("10");
  await expect(page.getByTestId("sd-row-D2")).toContainText("9");

  await page.getByTestId("sd-create-table").click();
  await expect(page.locator("#created")).toHaveText("Title,Conc (nM),Response:Y1,Response:Y2|5");
});
