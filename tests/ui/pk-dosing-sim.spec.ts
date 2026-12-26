import { expect, test } from "./fixtures";

test("PkDosingPanel simulates oral/IV steady state and emits profile TableData", async ({ page }) => {
  await page.goto("/tests/ui/pk-dosing-sim.html");
  await expect(page.getByTestId("pk-thalf")).toHaveText("6.93", { timeout: 25_000 });
  await expect(page.getByTestId("pk-css-avg")).toHaveText("3.33");

  await page.getByTestId("pk-route-iv-bolus").click();
  await expect(page.getByTestId("pk-meta")).toContainText("Tmax,ss = 0.00 h");

  await page.getByTestId("pk-create-table").click();
  await expect(page.locator("#created")).toHaveText("73:Time (h),Conc (mg/L)");
});
