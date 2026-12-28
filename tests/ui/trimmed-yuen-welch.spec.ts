import { expect, test } from "./fixtures";
test("TrimmedYuenWelchPanel computes Yuen t & delta_R, validates trim, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/trimmed-yuen-welch.html");
  await expect(page.getByTestId("yuen-output")).toContainText("δ_R=", { timeout: 25_000 });
  await page.getByTestId("yuen-trim").fill("0.4");
  await expect(page.getByTestId("yuen-error")).toBeVisible();
  await page.getByTestId("yuen-trim").fill("0.2");
  await page.getByTestId("yuen-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Note");
});