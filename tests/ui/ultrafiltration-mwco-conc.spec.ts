import { expect, test } from "./fixtures";
test("UltrafiltrationMwcoConcDialog switches tabs, validates volume, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/ultrafiltration-mwco-conc.html");
  await expect(page.getByTestId("mwco-output")).toContainText("Fold=5.0×", { timeout: 25_000 });
  await page.getByTestId("mwco-vfinal").fill("25");
  await expect(page.getByTestId("mwco-error")).toBeVisible();
  await page.getByTestId("mwco-tab-diafiltration-exchange").click();
  await expect(page.getByTestId("mwco-output")).toContainText("Exchanged=99.9%");
  await page.getByTestId("mwco-tab-mwco-retention-sizing").click();
  await expect(page.getByTestId("mwco-output")).toContainText("Filter=30 kDa");
  await page.getByTestId("mwco-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("MWCO Cutoff Sizing,Value");
});
