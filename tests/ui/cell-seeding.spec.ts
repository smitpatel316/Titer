import { expect, test } from "./fixtures";

test("CellSeedingDialog computes live cells/mL, warns when too dilute, and rejects 0 live count", async ({ page }) => {
  await page.goto("/tests/ui/cell-seeding.html");
  await expect(page.getByTestId("cs-conc")).toHaveText("1.00e+6", { timeout: 25_000 });
  await expect(page.getByTestId("cs-badge")).toHaveText("Ready to seed");

  await page.getByTestId("cs-target").fill("200000");
  await expect(page.getByTestId("cs-badge")).toContainText("Centrifuge");

  await page.getByTestId("cs-live").fill("0, 0");
  await expect(page.getByTestId("cs-error")).toContainText("must be > 0");
});
