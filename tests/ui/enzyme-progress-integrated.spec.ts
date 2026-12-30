import { expect, test } from "./fixtures";
test("EnzymeProgressIntegratedDialog switches tabs, validates product, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/enzyme-progress-integrated.html");
  await expect(page.getByTestId("enzp-output")).toContainText("Depletion=8.0%", { timeout: 25_000 });
  await page.getByTestId("enzp-prod").fill("250");
  await expect(page.getByTestId("enzp-error")).toBeVisible();
  await page.getByTestId("enzp-tab-linear-velocity-window").click();
  await expect(page.getByTestId("enzp-output")).toContainText("Window=10.0 min");
  await page.getByTestId("enzp-tab-first-order-kcat-km").click();
  await expect(page.getByTestId("enzp-output")).toContainText("kcat/Km=");
  await page.getByTestId("enzp-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("First-Order kcat/Km ([S] << Km),Value");
});
