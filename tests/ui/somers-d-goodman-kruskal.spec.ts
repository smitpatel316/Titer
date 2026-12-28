import { expect, test } from "./fixtures";
test("SomersDGoodmanKruskalPanel computes gamma/D/tau_b, validates counts, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/somers-d-goodman-kruskal.html");
  await expect(page.getByTestId("sdg-output")).toContainText("γ=", { timeout: 25_000 });
  await page.getByTestId("sdg-input").fill("-1,2\n3,4");
  await expect(page.getByTestId("sdg-error")).toBeVisible();
  await page.getByTestId("sdg-input").fill("10,2\n2,10");
  await page.getByTestId("sdg-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Measure,Value,Detail");
});