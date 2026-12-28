import { expect, test } from "./fixtures";
test("AntibodyEngineeringScfvDialog switches tabs, validates conc, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/antibody-engineering-scfv.html");
  await expect(page.getByTestId("ab-output")).toContainText("Molarity: 10.00 µM", { timeout: 25_000 });
  await page.getByTestId("ab-tab-avidity-ceff").click();
  await expect(page.getByTestId("ab-output")).toContainText("1000×");
  await page.getByTestId("ab-tab-affinity-koff").click();
  await expect(page.getByTestId("ab-output")).toContainText("Kd: 1.00 nM");
  await page.getByTestId("ab-tab-format-valency").click();
  await page.getByTestId("ab-conc").fill("-2");
  await expect(page.getByTestId("ab-error")).toBeVisible();
  await page.getByTestId("ab-conc").fill("1.5");
  await page.getByTestId("ab-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Value");
});