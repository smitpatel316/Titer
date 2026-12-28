import { expect, test } from "./fixtures";
test("MantelProcrustesRvPanel computes RV & RV2, validates blocks, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/mantel-procrustes-rv.html");
  await expect(page.getByTestId("rv-output")).toContainText("RV=", { timeout: 25_000 });
  await page.getByTestId("rv-input").fill("NaN,2\n2,4\n3,6\n4,8\n---\n1,2\n2,4\n3,6\n4,8");
  await expect(page.getByTestId("rv-error")).toBeVisible();
  await page.getByTestId("rv-input").fill("1,2\n2,4\n3,6\n4,8\n5,9\n---\n1.1,0.5\n1.9,1.2\n3.1,1.8\n3.8,2.5\n5.2,3.1");
  await page.getByTestId("rv-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Detail");
});