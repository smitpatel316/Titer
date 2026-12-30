import { expect, test } from "./fixtures";
test("MantelPartialThreeMatrixPanel computes partial r, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/mantel-partial-three-matrix.html");
  await expect(page.getByTestId("pmantel-output")).toContainText("r(A,B·C)=", { timeout: 25_000 });
  await page.getByTestId("pmantel-input").fill("invalid matrix");
  await expect(page.getByTestId("pmantel-error")).toBeVisible();
  await page.getByTestId("pmantel-input").fill("0 1 2 3\n1 0 1 2\n2 1 0 1\n3 2 1 0\n\n0 1.2 2.1 2.9\n1.2 0 0.8 2.2\n2.1 0.8 0 1.1\n2.9 2.2 1.1 0\n\n0 3 1 4\n3 0 2 1\n1 2 0 3\n4 1 3 0");
  await expect(page.getByTestId("pmantel-output")).toContainText("p=");
  await page.getByTestId("pmantel-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Partial Mantel Metric,Value,Note");
});
