import { expect, test } from "./fixtures";
test("CovalentKinactKiDialog switches tabs, validates KI, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/covalent-kinact-ki.html");
  await expect(page.getByTestId("cov-output")).toContainText("Eff=", { timeout: 25_000 });
  await page.getByTestId("cov-ki").fill("-1");
  await expect(page.getByTestId("cov-error")).toBeVisible();
  await page.getByTestId("cov-tab-presteady-burst-site").click();
  await expect(page.getByTestId("cov-output")).toContainText("Active=");
  await page.getByTestId("cov-tab-time-dep-ic50-shift").click();
  await expect(page.getByTestId("cov-output")).toContainText("TDI");
  await page.getByTestId("cov-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("TDI / Shift Check,Value");
});