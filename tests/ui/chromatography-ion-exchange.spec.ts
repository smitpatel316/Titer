import { expect, test } from "./fixtures";
test("ChromatographyIonExchangeDialog switches tabs, validates pI, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/chromatography-ion-exchange.html");
  await expect(page.getByTestId("iex-output")).toContainText("Anion", { timeout: 25_000 });
  await page.getByTestId("iex-tab-salt-gradient-cv").click();
  await expect(page.getByTestId("iex-output")).toContainText("100 mL");
  await page.getByTestId("iex-tab-dbc-load-sizing").click();
  await expect(page.getByTestId("iex-output")).toContainText("Min CV:");
  await page.getByTestId("iex-tab-iex-resin-ph").click();
  await page.getByTestId("iex-pi").fill("15");
  await expect(page.getByTestId("iex-error")).toBeVisible();
  await page.getByTestId("iex-pi").fill("6");
  await page.getByTestId("iex-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Value");
});