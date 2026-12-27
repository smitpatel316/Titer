import { expect, test } from "./fixtures";

test("HemocytometerCultureDialog edits all 3 tabs live and emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/hemocytometer-culture.html");
  await expect(page.getByTestId("hc-live-conc")).toHaveText("1.00e+6", { timeout: 25_000 });
  await expect(page.getByTestId("hc-viability")).toHaveText("95.2%");

  await page.getByTestId("hc-df").fill("4");
  await expect(page.getByTestId("hc-live-conc")).toHaveText("2.00e+6");

  await page.getByTestId("hc-tab-split").click();
  await expect(page.getByTestId("hc-stock-vessel")).toHaveText("0.75 mL");
  await page.getByTestId("hc-area").fill("150");
  await expect(page.getByTestId("hc-stock-vessel")).toHaveText("1.50 mL");

  await page.getByTestId("hc-tab-cryo").click();
  await expect(page.getByTestId("hc-vials")).toHaveText("5 vials");
  await page.getByTestId("hc-cells-vial").fill("1000000");
  await expect(page.getByTestId("hc-vials")).toHaveText("10 vials");

  await page.getByTestId("hc-cells-vial").fill("");
  await expect(page.getByTestId("hc-error")).toBeVisible();

  await page.getByTestId("hc-cells-vial").fill("1000000");
  await page.getByTestId("hc-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Amount,Notes");
});
