import { expect, test } from "./fixtures";
test("MultivariateMardiaSkewPanel computes b1/b2/Out, rejects collinear matrix, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/multivariate-mardia-skew.html");
  await expect(page.getByTestId("mrd-output")).toContainText("b₁=", { timeout: 25_000 });
  await page.getByTestId("mrd-input").fill("1,2\n2,4\n3,6\n4,8\n5,10\n6,12");
  await expect(page.getByTestId("mrd-error")).toBeVisible();
  await page.getByTestId("mrd-input").fill("X,Y\n1.0,2.1\n2.1,3.9\n2.8,6.2\n4.2,7.9\n5.0,10.1\n3.5,6.8");
  await page.getByTestId("mrd-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Mardia Diagnostic,Value,p-value / Note");
});