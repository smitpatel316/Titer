import { expect, test } from "./fixtures";
test("ClindamycinPkDosingDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clindamycin-pk-dosing.html");
  await expect(page.getByTestId("clinda-output")).toContainText("Daily=1800 mg", { timeout: 25_000 });
  await page.getByTestId("clinda-wt").fill("0");
  await expect(page.getByTestId("clinda-error")).toBeVisible();
  await page.getByTestId("clinda-wt").fill("70");
  await page.getByTestId("clinda-tab-clinda-iv-conc").click();
  await expect(page.getByTestId("clinda-output")).toContainText("Conc=12.0 mg/mL");
  await page.getByTestId("clinda-tab-clinda-infusion-rate").click();
  await expect(page.getByTestId("clinda-output")).toContainText("Rate=20.0 mg/min");
  await page.getByTestId("clinda-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Clindamycin Rate,Value");
});
