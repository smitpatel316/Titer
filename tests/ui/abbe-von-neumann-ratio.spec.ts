import { expect, test } from "./fixtures";
test("AbbeVonNeumannRatioPanel computes eta/R/p, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/abbe-von-neumann-ratio.html");
  await expect(page.getByTestId("abbe-output")).toContainText("η=0.11", { timeout: 25_000 });
  await page.getByTestId("abbe-input").fill("1 2 3");
  await expect(page.getByTestId("abbe-error")).toBeVisible();
  await page.getByTestId("abbe-input").fill("1 2 3 4 5 6 7 8 9 10");
  await expect(page.getByTestId("abbe-output")).toContainText("R=0.05");
  await page.getByTestId("abbe-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Abbe / von Neumann Metric,Value,Note");
});
