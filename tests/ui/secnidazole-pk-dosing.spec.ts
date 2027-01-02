import { expect, test } from "./fixtures";

test("SecnidazolePkDosingDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/secnidazole-pk-dosing.html");
  await expect(page.getByTestId("sec-output")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("sec-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("sec-tab-sec-window-gate").click();
  await expect(page.getByTestId("sec-output")).toContainText("PUMP & DISCARD");
  await page.getByTestId("sec-tab-sec-safety-gate").click();
  await page.getByLabel("Cockayne syndrome").selectOption("yes");
  await expect(page.getByTestId("sec-output")).toContainText("CONTRAINDICATED");
  await page.getByTestId("sec-tab-sec-single-dose").click();
  await page.getByLabel("Patient age (years)").fill("8");
  await expect(page.getByTestId("sec-error")).toBeVisible();
});
