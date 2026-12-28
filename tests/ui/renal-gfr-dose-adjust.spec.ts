import { expect, test } from "./fixtures";

test("RenalGfrDoseAdjustDialog switches tabs, validates SCr, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/renal-gfr-dose-adjust.html");
  await expect(page.getByTestId("renal-output")).toContainText("eGFR:", { timeout: 25_000 });

  await page.getByTestId("renal-tab-renal-adjust").click();
  await expect(page.getByTestId("renal-output")).toContainText("Q:");

  await page.getByTestId("renal-tab-auc-dosing").click();
  await expect(page.getByTestId("renal-output")).toContainText("1400 mg");

  await page.getByTestId("renal-tab-egfr").click();
  await page.getByTestId("renal-scr").fill("0");
  await expect(page.getByTestId("renal-error")).toBeVisible();
  await page.getByTestId("renal-scr").fill("1.2");

  await page.getByTestId("renal-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units / Stage");
});
