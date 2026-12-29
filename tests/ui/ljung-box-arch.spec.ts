import { expect, test } from "./fixtures";
test("LjungBoxArchPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/ljung-box-arch.html");
  await expect(page.getByTestId("ljungbox-output")).toContainText('Q=', { timeout: 25_000 });
  await page.getByTestId("ljungbox-input").fill('0.1,abc');
  await expect(page.getByTestId("ljungbox-error")).toBeVisible();
  await page.getByTestId("ljungbox-input").fill('0.42 -0.18 0.31 -0.55 0.12 0.68 -0.24 0.05 -0.37 0.49 -0.61 0.22 0.14 -0.08 0.53 -0.44 0.29 -0.16 0.71 -0.33');
  await page.getByTestId("ljungbox-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Ljung-Box / ARCH-LM residual diagnostics,Value');
});
