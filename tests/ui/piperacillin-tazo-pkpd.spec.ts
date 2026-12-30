import { expect, test } from "./fixtures";
test("PiperacillinTazoPkpdDialog switches tabs, validates CrCl, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/piperacillin-tazo-pkpd.html");
  await expect(page.getByTestId("pip-output")).toContainText("fT>MIC=", { timeout: 25_000 });
  await page.getByTestId("pip-crcl").fill("0");
  await expect(page.getByTestId("pip-error")).toBeVisible();
  await page.getByTestId("pip-crcl").fill("80");
  await page.getByTestId("pip-tab-piptazo-renal-dose").click();
  await expect(page.getByTestId("pip-output")).toContainText("4.5 g q8h");
  await page.getByTestId("pip-tab-piptazo-infusion-rate").click();
  await expect(page.getByTestId("pip-output")).toContainText("25.0 mL/hr");
  await page.getByTestId("pip-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Pip-Tazo Pump Settings,Value");
});
