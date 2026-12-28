import { expect, test } from "./fixtures";
test("TransdermalFickFluxDialog switches tabs, validates slope, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/transdermal-fick-flux.html");
  await expect(page.getByTestId("tff-output")).toContainText("Jss=", { timeout: 25_000 });
  await page.getByTestId("tff-slope").fill("-1");
  await expect(page.getByTestId("tff-error")).toBeVisible();
  await page.getByTestId("tff-tab-potts-guy-kp").click();
  await expect(page.getByTestId("tff-output")).toContainText("logKp=");
  await page.getByTestId("tff-tab-lag-time-diffusivity").click();
  await expect(page.getByTestId("tff-output")).toContainText("D=");
  await page.getByTestId("tff-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Value");
});