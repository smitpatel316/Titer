import { expect, test } from "./fixtures";
test("DoxycyclinePkDosingDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/doxycycline-pk-dosing.html");
  await expect(page.getByTestId("doxy-output")).toContainText("Daily=200 mg", { timeout: 25_000 });
  await page.getByTestId("doxy-tab-doxy-iv-conc").click();
  await expect(page.getByTestId("doxy-output")).toContainText("Conc=0.40 mg/mL (OK 0.1-1.0)");
  await page.getByTestId("doxy-vol").fill("0");
  await expect(page.getByTestId("doxy-error")).toBeVisible();
  // M3: window verdict visible in dialog, not only in inserted table.
  await page.getByTestId("doxy-vol").fill("50");
  await expect(page.getByTestId("doxy-output")).toContainText("Conc=2.00 mg/mL (OUT OF RANGE 0.1-1.0)");
  await page.getByTestId("doxy-vol").fill("250");
  await page.getByTestId("doxy-tab-doxy-fauc-mic").click();
  await expect(page.getByTestId("doxy-output")).toContainText("fAUC/MIC=");
  await expect(page.getByTestId("doxy-output")).toContainText("Target >=25 met");
  // M4: daily dose follows the regimen (adult 200) and is editable.
  await expect(page.getByTestId("doxy-daily")).toHaveValue("200");
  await page.getByTestId("doxy-mic").fill("10");
  await expect(page.getByTestId("doxy-output")).toContainText("Below 25");
  await page.getByTestId("doxy-mic").fill("0.25");
  await page.getByTestId("doxy-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Doxycycline PK/PD,Value");
});
