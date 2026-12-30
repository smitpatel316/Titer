import { expect, test } from "./fixtures";
test("PowerDiagnosticSensSpecPanel computes Buderer N, validates sens, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/power-diagnostic-sens-spec.html");
  await expect(page.getByTestId("diagp-output")).toContainText("N=695", { timeout: 25_000 });
  await page.getByTestId("diagp-sens").fill("1.5");
  await expect(page.getByTestId("diagp-error")).toBeVisible();
  await page.getByTestId("diagp-sens").fill("0.9");
  await expect(page.getByTestId("diagp-output")).toContainText("Sens:695");
  await page.getByTestId("diagp-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Buderer Diagnostic Sample Size,Value,Note");
});
