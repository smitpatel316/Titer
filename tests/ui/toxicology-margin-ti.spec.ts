import { expect, test } from "./fixtures";
test("ToxicologyMarginTiDialog switches tabs, validates TD50, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/toxicology-margin-ti.html");
  await expect(page.getByTestId("tox-output")).toContainText("TI: 10.0", { timeout: 25_000 });
  await page.getByTestId("tox-tab-exposure-mos").click();
  await expect(page.getByTestId("tox-output")).toContainText("10.0×");
  await page.getByTestId("tox-tab-herg-safety-margin").click();
  await expect(page.getByTestId("tox-output")).toContainText("60×");
  await page.getByTestId("tox-tab-ti-csf").click();
  await page.getByTestId("tox-td50").fill("0");
  await expect(page.getByTestId("tox-error")).toBeVisible();
  await page.getByTestId("tox-td50").fill("100");
  await page.getByTestId("tox-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Value");
});