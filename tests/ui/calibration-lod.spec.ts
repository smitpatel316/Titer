import { expect, test } from "./fixtures";

test("CalibrationLodPanel computes ICH LOD/LOQ, switches weighting, and emits table", async ({ page }) => {
  await page.goto("/tests/ui/calibration-lod.html");
  await expect(page.getByTestId("cal-slope")).toContainText("2.00", { timeout: 25_000 });
  await expect(page.getByTestId("cal-lod")).toContainText(/\d/);
  await expect(page.getByTestId("cal-unk-conc")).toContainText("25.0");

  await page.getByTestId("cal-w-1x").click();
  await expect(page.getByTestId("cal-slope")).toContainText("2.00");

  await page.getByTestId("cal-create-table").click();
  await expect(page.locator("#created")).toHaveText(
    "Nominal Conc,Response,Weight,Back-Calc Conc,%RE,Flag",
  );
});
