import { expect, test } from "./fixtures";

test("CloningCalculatorDialog plans ligation ratios, checks transformation CFU/ug, and emits table", async ({ page }) => {
  await page.goto("/tests/ui/cloning-calculator.html");
  await expect(page.getByTestId("cl-insert-row")).toContainText("37.50", { timeout: 25_000 });
  await expect(page.getByTestId("cl-water")).toContainText("17.50 µL");

  await page.getByTestId("cl-create-table").click();
  await expect(page.locator("#created")).toHaveText(
    "Fragment,Length (bp),Ratio,Mass (ng),pmol,Vol (µL)",
  );

  await page.getByTestId("cl-tab-transform").click();
  await expect(page.getByTestId("tx-cfu")).toHaveText("1.50e+7");
  await expect(page.getByTestId("tx-tier")).toHaveText("moderate");
});
