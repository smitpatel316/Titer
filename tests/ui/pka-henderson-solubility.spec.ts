import { expect, test } from "./fixtures";
test("PkaHendersonSolubilityDialog switches tabs, validates pH, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/pka-henderson-solubility.html");
  await expect(page.getByTestId("pka-output")).toContainText("S=", { timeout: 25_000 });
  await page.getByTestId("pka-ph").fill("20");
  await expect(page.getByTestId("pka-error")).toBeVisible();
  await page.getByTestId("pka-tab-bcs-dose-number").click();
  await expect(page.getByTestId("pka-output")).toContainText("D₀=");
  await page.getByTestId("pka-tab-salt-screen-phmax").click();
  await expect(page.getByTestId("pka-output")).toContainText("pH_max=");
  await page.getByTestId("pka-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Salt Screening pH_max,Value");
});