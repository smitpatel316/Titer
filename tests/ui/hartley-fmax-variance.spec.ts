import { expect, test } from "./fixtures";
test("HartleyFmaxVariancePanel computes Fmax & p, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/hartley-fmax-variance.html");
  await expect(page.getByTestId("hf-output")).toContainText("Fmax=160.0", { timeout: 25_000 });
  await page.getByTestId("hf-input").fill("1 2 3");
  await expect(page.getByTestId("hf-error")).toBeVisible();
  await page.getByTestId("hf-input").fill("10 11 10 9\n12 11 13 12\n2 10 18 26");
  await expect(page.getByTestId("hf-output")).toContainText("p≤");
  await page.getByTestId("hf-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Hartley F_max Metric,Value,Note");
});
