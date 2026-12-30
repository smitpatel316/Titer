import { expect, test } from "./fixtures";
test("ClsiEp34ExtendedDilutionPanel computes recovery & bias, validates df, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep34-extended-dilution.html");
  await expect(page.getByTestId("ep34-output")).toContainText("PASS", { timeout: 25_000 });
  await page.getByTestId("ep34-df").fill("1");
  await expect(page.getByTestId("ep34-error")).toBeVisible();
  await page.getByTestId("ep34-df").fill("10");
  await expect(page.getByTestId("ep34-output")).toContainText("Recovery=100.0%");
  await page.getByTestId("ep34-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("CLSI EP34 Dilution Metric,Value,Verdict / Note");
});
