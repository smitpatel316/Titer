import { expect, test } from "./fixtures";
test("DoxycyclinePkDosingDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/doxycycline-pk-dosing.html");
  await expect(page.getByTestId("doxy-output")).toContainText("Daily=200 mg", { timeout: 25_000 });
  await page.getByTestId("doxy-tab-doxy-iv-conc").click();
  await expect(page.getByTestId("doxy-output")).toContainText("Conc=0.40 mg/mL");
  await page.getByTestId("doxy-vol").fill("0");
  await expect(page.getByTestId("doxy-error")).toBeVisible();
  await page.getByTestId("doxy-vol").fill("250");
  await page.getByTestId("doxy-tab-doxy-fauc-mic").click();
  await expect(page.getByTestId("doxy-output")).toContainText("fAUC/MIC=");
  await page.getByTestId("doxy-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Doxycycline PK/PD,Value");
});
