import { expect, test } from "./fixtures";
test("ProteinCrystallizationScreenDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/protein-crystallization-screen.html");
  await expect(page.getByTestId("xtal-output")).toContainText('Equilibrated=', { timeout: 25_000 });
  await page.getByTestId("xtal-input-0").fill('0');
  await expect(page.getByTestId("xtal-error")).toBeVisible();
  await page.getByTestId("xtal-input-0").fill("10");
  await page.getByTestId("xtal-tab-reservoir-dilution").click();
  await expect(page.getByTestId("xtal-output")).toContainText('Stock=');
  await page.getByTestId("xtal-tab-cryoprotectant").click();
  await expect(page.getByTestId("xtal-output")).toContainText('Add=');
  await page.getByTestId("xtal-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Cryoprotectant addition,Value');
});
