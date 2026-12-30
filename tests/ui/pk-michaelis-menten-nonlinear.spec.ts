import { expect, test } from "./fixtures";
test("PkMichaelisMentenNonlinearDialog switches tabs, validates R0, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/pk-michaelis-menten-nonlinear.html");
  await expect(page.getByTestId("mmpk-output")).toContainText("Css=6.00 mg/L", { timeout: 25_000 });
  await page.getByTestId("mmpk-r0").fill("600");
  await expect(page.getByTestId("mmpk-error")).toBeVisible();
  await page.getByTestId("mmpk-tab-dose-for-target-css").click();
  await expect(page.getByTestId("mmpk-output")).toContainText("R0=300.0 mg/day");
  await page.getByTestId("mmpk-tab-vmax-km-two-dose").click();
  await expect(page.getByTestId("mmpk-output")).toContainText("Vmax=500");
  await page.getByTestId("mmpk-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Two-Dose Michaelis-Menten Fit,Value");
});
