import { expect, test } from "./fixtures";
test("MinocyclinePkDosingDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/minocycline-pk-dosing.html");
  await expect(page.getByTestId("mino-output")).toContainText("Load=200 / Maint=100 mg", { timeout: 25_000 });
  await page.getByTestId("mino-tab-mino-iv-conc").click();
  await expect(page.getByTestId("mino-output")).toContainText("Conc=0.20 mg/mL");
  await page.getByTestId("mino-vol").fill("0");
  await expect(page.getByTestId("mino-error")).toBeVisible();
  await page.getByTestId("mino-vol").fill("500");
  await page.getByTestId("mino-tab-mino-fauc-mic").click();
  await expect(page.getByTestId("mino-output")).toContainText("fAUC/MIC=");
  await page.getByTestId("mino-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Minocycline PK/PD,Value");
});
