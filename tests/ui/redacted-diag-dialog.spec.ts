import { expect, test } from "./fixtures";

test("RedactedDiagDialog scrubs secrets, toggles error log, and downloads clean bundle", async ({ page }) => {
  await page.goto("/tests/ui/redacted-diag-dialog.html");
  await expect(page.getByRole("heading", { name: "Redacted Diagnostic Bundle" })).toBeVisible();
  await expect(page.getByTestId("redacted-diag-audit")).toContainText("Privacy audit passed");

  const json = page.getByTestId("redacted-diag-json");
  await expect(json).not.toContainText("PRIVATE_VALUE_42");
  await expect(json).not.toContainText("scientist@example.org");
  await expect(json).toContainText("<REDACTED_PATH>");

  await page.getByTestId("redacted-diag-include-errors").uncheck();
  await expect(json).toContainText('"errorLog": []');

  await page.getByTestId("redacted-diag-download").click();
  await expect(page.locator("#downloaded")).toHaveText("titer-diagnostic-redacted.json:true:true");
});
