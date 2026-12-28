import { expect, test } from "./fixtures";
test("ShannonSimpsonDiversityPanel computes H', 1-D, Chao1, validates counts, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/shannon-simpson-diversity.html");
  await expect(page.getByTestId("div-output")).toContainText("Chao1=", { timeout: 25_000 });
  await page.getByTestId("div-input").fill("NaN,5\nB,10");
  await expect(page.getByTestId("div-error")).toBeVisible();
  await page.getByTestId("div-input").fill("A,45\nB,32\nC,18\nD,1");
  await page.getByTestId("div-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Index,Value");
});