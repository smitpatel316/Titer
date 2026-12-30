import { expect, test } from "./fixtures";
test("RarefactionExpectedRichnessPanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/rarefaction-expected-richness.html");
  await expect(page.getByTestId("rar-output")).toContainText("m=50", { timeout: 25_000 });
  await page.getByTestId("rar-input").fill("1 0");
  await expect(page.getByTestId("rar-error")).toBeVisible();
  await page.getByTestId("rar-input").fill("10 20 30 40");
  await expect(page.getByTestId("rar-output")).toContainText("ES=");
  await page.getByTestId("rar-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Hurlbert Rarefaction,Value,Notes");
});
