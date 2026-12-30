import { expect, test } from "./fixtures";
test("LithiumPkDosingDialog switches tabs, validates CrCl, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/lithium-pk-dosing.html");
  await expect(page.getByTestId("li-output")).toContainText("CL=28.8 L/d", { timeout: 25_000 });
  await page.getByTestId("li-crcl").fill("0");
  await expect(page.getByTestId("li-error")).toBeVisible();
  await page.getByTestId("li-crcl").fill("80");
  await page.getByTestId("li-tab-lithium-maintenance-dose").click();
  await expect(page.getByTestId("li-output")).toContainText("Dose=");
  await page.getByTestId("li-tab-lithium-steady-state-css").click();
  await expect(page.getByTestId("li-output")).toContainText("Css=0.85 mEq/L");
  await page.getByTestId("li-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Lithium Steady-State Css,Value");
});
