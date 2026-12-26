import { expect, test } from "./fixtures";

test("MethodAgreementPanel computes CCC/bias, detects proportional bias, and rejects mismatched counts", async ({ page }) => {
  await page.goto("/tests/ui/method-agreement.html");
  await expect(page.getByTestId("ma-ccc")).toHaveText("1.0000", { timeout: 25_000 });
  await expect(page.getByTestId("ma-bias")).toHaveText("0.00");

  await page.getByTestId("ma-cand").fill("13, 26, 39, 52, 65");
  await expect(page.getByTestId("ma-prop-warning")).toBeVisible();

  await page.getByTestId("ma-cand").fill("10, 20");
  await expect(page.getByTestId("ma-error")).toContainText("equal length");
});
