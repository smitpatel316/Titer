import { expect, test } from "./fixtures";
test("ClsiEp16UncertaintyPanel computes sigma tier, validates CV, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep16-uncertainty.html");
  await expect(page.getByTestId("ep16-output")).toContainText("σ=6.75", { timeout: 25_000 });
  await page.getByTestId("ep16-cv").fill("0");
  await expect(page.getByTestId("ep16-error")).toBeVisible();
  await page.getByTestId("ep16-cv").fill("2.0");
  await expect(page.getByTestId("ep16-output")).toContainText("World-Class");
  await page.getByTestId("ep16-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("CLSI EP16 / Six-Sigma Metric,Value,Reference");
});
