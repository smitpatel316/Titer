import { expect, test } from "./fixtures";
test("MorisitaHornOverlapPanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/morisita-horn-overlap.html");
  await expect(page.getByTestId("mho-output")).toContainText("MH=0.99", { timeout: 25_000 });
  await page.getByTestId("mho-input").fill("0 0\n1 2");
  await expect(page.getByTestId("mho-error")).toBeVisible();
  await page.getByTestId("mho-input").fill("10 20 30 40\n12 18 32 38");
  await expect(page.getByTestId("mho-output")).toContainText("Dis=");
  await page.getByTestId("mho-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Morisita-Horn Metric,Value,Notes");
});
