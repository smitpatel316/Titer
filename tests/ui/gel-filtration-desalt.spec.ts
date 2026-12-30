import { expect, test } from "./fixtures";
test("GelFiltrationDesaltDialog switches tabs, validates volume, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/gel-filtration-desalt.html");
  await expect(page.getByTestId("desalt-output")).toContainText("Load=", { timeout: 25_000 });
  await page.getByTestId("desalt-vol").fill("-1");
  await expect(page.getByTestId("desalt-error")).toBeVisible();
  await page.getByTestId("desalt-vol").fill("2");
  await page.getByTestId("desalt-tab-dilution-recovery-factor").click();
  await expect(page.getByTestId("desalt-output")).toContainText("DF=1.75×");
  await page.getByTestId("desalt-tab-buffer-salt-removal").click();
  await expect(page.getByTestId("desalt-output")).toContainText("Salt=5.0 mM");
  await page.getByTestId("desalt-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Salt Removal,Value");
});
