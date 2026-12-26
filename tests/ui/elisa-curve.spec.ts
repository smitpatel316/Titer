import { expect, test } from "./fixtures";

test("ElisaCurveDialog fits 4PL curve, updates dilution override, and emits concentration table", async ({ page }) => {
  await page.goto("/tests/ui/elisa-curve.html");
  await expect(page.getByTestId("elisa-r2")).toContainText("1.00000", { timeout: 25_000 });
  await expect(page.getByTestId("elisa-lloq")).toHaveText("1");
  await expect(page.getByTestId("elisa-uloq")).toHaveText("1000");
  await expect(page.getByTestId("elisa-unknown-U1")).toContainText("100.00");
  await expect(page.getByTestId("elisa-unknown-Low1")).toContainText("< LLOQ");

  await page.getByTestId("elisa-dilution-override").fill("10");
  await expect(page.getByTestId("elisa-unknown-U1")).toContainText("500.00");

  await page.getByTestId("elisa-create-table").click();
  await expect(page.locator("#created")).toHaveText("Title,Treated,Control");
});
