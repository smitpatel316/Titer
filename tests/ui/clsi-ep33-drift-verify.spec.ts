import { expect, test } from "./fixtures";
test("ClsiEp33DriftVerifyPanel computes drift, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep33-drift-verify.html");
  await expect(page.getByTestId("ep33-output")).toContainText("Pass", { timeout: 25_000 });
  await page.getByTestId("ep33-input").fill("1 2");
  await expect(page.getByTestId("ep33-error")).toBeVisible();
  await page.getByTestId("ep33-input").fill("100 100.5 101 101.2 101.8 102");
  await expect(page.getByTestId("ep33-output")).toContainText("Drift=");
  await page.getByTestId("ep33-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("CLSI EP33 Drift Metric,Value,Notes");
});
