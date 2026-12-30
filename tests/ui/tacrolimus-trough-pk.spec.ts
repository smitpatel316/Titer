import { expect, test } from "./fixtures";
test("TacrolimusTroughPkDialog switches tabs, validates weight, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/tacrolimus-trough-pk.html");
  await expect(page.getByTestId("tac-output")).toContainText("Daily=7.0 mg", { timeout: 25_000 });
  await page.getByTestId("tac-wt").fill("0");
  await expect(page.getByTestId("tac-error")).toBeVisible();
  await page.getByTestId("tac-wt").fill("70");
  await page.getByTestId("tac-tab-tacrolimus-dose-ratio-adj").click();
  await expect(page.getByTestId("tac-output")).toContainText("New=6.4 mg");
  await page.getByTestId("tac-tab-tacrolimus-auc-trough-est").click();
  await expect(page.getByTestId("tac-output")).toContainText("AUC=98.9");
  await page.getByTestId("tac-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Tacrolimus AUC₀₋₁₂ Proxy,Value");
});
