import { expect, test } from "./fixtures";
test("PlasmaProteinBindingDialog switches tabs, validates cBuffer, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/plasma-protein-binding.html");
  await expect(page.getByTestId("ppb-output")).toContainText("PASS", { timeout: 25_000 });
  await page.getByTestId("ppb-cbuf").fill("-5");
  await expect(page.getByTestId("ppb-error")).toBeVisible();
  await page.getByTestId("ppb-tab-blood-plasma-rb").click();
  await expect(page.getByTestId("ppb-output")).toContainText("Rb=");
  await page.getByTestId("ppb-tab-unbound-target-margin").click();
  await expect(page.getByTestId("ppb-output")).toContainText("Cu/IC50=");
  await page.getByTestId("ppb-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value");
});