import { expect, test } from "./fixtures";
test("PowerWilcoxonNoetherPanel computes n1/n2/N, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/power-wilcoxon-noether.html");
  await expect(page.getByTestId("nw-output")).toContainText("n1=33", { timeout: 25_000 });
  await page.getByTestId("nw-p").fill("0.5");
  await expect(page.getByTestId("nw-error")).toBeVisible();
  await page.getByTestId("nw-p").fill("0.75");
  await expect(page.getByTestId("nw-output")).toContainText("N=");
  await page.getByTestId("nw-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Noether Wilcoxon Sample Size,Value,Note");
});
