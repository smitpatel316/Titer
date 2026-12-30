import { expect, test } from "./fixtures";
test("ClsiEp29TraceabilityPanel computes expanded U, validates TEa, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep29-traceability.html");
  await expect(page.getByTestId("ep29-output")).toContainText("PASS", { timeout: 25_000 });
  await page.getByTestId("ep29-tea").fill("0");
  await expect(page.getByTestId("ep29-error")).toBeVisible();
  await page.getByTestId("ep29-tea").fill("5.0");
  await expect(page.getByTestId("ep29-output")).toContainText("U=3.61");
  await page.getByTestId("ep29-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("CLSI EP29 Uncertainty Budget,Value,Share / Criterion");
});
