import { expect, test } from "./fixtures";
test("ClsiEp31VerificationPanel computes bias/tol, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep31-verification.html");
  await expect(page.getByTestId("ep31-output")).toContainText("Tol=100%", { timeout: 25_000 });
  await page.getByTestId("ep31-input").fill("100 101\n120 119");
  await expect(page.getByTestId("ep31-error")).toBeVisible();
  await page.getByTestId("ep31-input").fill("100 101\n120 119\n140 142\n160 161\n180 179\n200 202");
  await expect(page.getByTestId("ep31-output")).toContainText("Bias=0.67");
  await page.getByTestId("ep31-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("CLSI EP31 Verification Metric,Value,Criterion");
});
