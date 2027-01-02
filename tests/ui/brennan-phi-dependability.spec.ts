import { expect, test } from "./fixtures";

test("BrennanPhiDependabilityPanel computes E*rho^2 and Phi, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/brennan-phi-dependability.html");
  await expect(page.getByTestId("brennan-phi-dependability-panel")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("bpd-output")).toContainText("Phi=");
  await page.getByTestId("bpd-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("G and D study parameters").fill("-1 0.8 3.6 10 0");
  await expect(page.getByTestId("bpd-error")).toBeVisible();
});
