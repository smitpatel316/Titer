import { expect, test } from "./fixtures";
test("ClindamycinPkDosingDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clindamycin-pk-dosing.html");
  await expect(page.getByTestId("clinda-output")).toContainText("Daily=1800 mg", { timeout: 25_000 });
  // Sweep198 M2: adult fixed dose has no weight input and cannot be
  // blocked by a stale weight; weight validation applies to peds only.
  await expect(page.getByTestId("clinda-wt")).toHaveCount(0);
  await page.getByTestId("clinda-ind").selectOption("peds");
  await page.getByTestId("clinda-wt").fill("0");
  await expect(page.getByTestId("clinda-error")).toBeVisible();
  await page.getByTestId("clinda-wt").fill("100");
  // LM2: cap-hit disclosed in dialog output.
  await expect(page.getByTestId("clinda-output")).toContainText("Daily=2700 mg (capped at 2700 mg/d)");
  await page.getByTestId("clinda-ind").selectOption("adult");
  await expect(page.getByTestId("clinda-output")).toContainText("Daily=1800 mg");
  await page.getByTestId("clinda-tab-clinda-iv-conc").click();
  await expect(page.getByTestId("clinda-output")).toContainText("Conc=12.0 mg/mL (<=18 OK)");
  // M3/M4: dose is a real input; cap verdict visible in dialog.
  await page.getByTestId("clinda-vol").fill("25");
  await expect(page.getByTestId("clinda-output")).toContainText("Conc=24.0 mg/mL (>18 EXCEEDS cap)");
  await page.getByTestId("clinda-vol").fill("50");
  await page.getByTestId("clinda-tab-clinda-infusion-rate").click();
  await expect(page.getByTestId("clinda-output")).toContainText("Rate=20.0 mg/min (<=30 OK)");
  await page.getByTestId("clinda-min").fill("10");
  await expect(page.getByTestId("clinda-output")).toContainText("Rate=60.0 mg/min (>30 EXCEEDS cap)");
  await page.getByTestId("clinda-min").fill("30");
  await page.getByTestId("clinda-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Clindamycin Rate,Value");
});
