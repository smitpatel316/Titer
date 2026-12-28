import { expect, test } from "./fixtures";
test("MicroplateDilutionMatrixDialog switches tabs, checks DMSO ceiling, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/microplate-dilution-matrix.html");
  await expect(page.getByTestId("mpdm-output")).toContainText("Synergy", { timeout: 25_000 });
  await page.getByTestId("mpdm-tab-dose-series-stock").click();
  await expect(page.getByTestId("mpdm-output")).toContainText("Top DMSO:");
  await page.getByTestId("mpdm-dmso").fill("0.01");
  await expect(page.getByTestId("mpdm-error")).toBeVisible();
  await page.getByTestId("mpdm-tab-plate-dead-volume").click();
  await expect(page.getByTestId("mpdm-output")).toContainText("wells");
  await page.getByTestId("mpdm-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Budget Item,Value");
});