import { expect, test } from "./fixtures";

test("AmodiaquinePkDosingDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/amodiaquine-pk-dosing.html");
  await expect(page.getByTestId("aq-output")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("aq-output")).toContainText("200/540mg/d");
  await page.getByTestId("aq-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("aq-tab-aq-tablet-supply").click();
  await expect(page.getByTestId("aq-output")).toContainText("165");
  await page.getByTestId("aq-tab-aq-safety-gate").click();
  await page.getByLabel("On efavirenz or zidovudine").selectOption("yes");
  await expect(page.getByTestId("aq-output")).toContainText("AVOID");
  await page.getByTestId("aq-tab-aq-who-band").click();
  await page.getByLabel("Weight (kg)").fill("2");
  await expect(page.getByTestId("aq-error")).toBeVisible();
});
