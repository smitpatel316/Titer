import { expect, test } from "./fixtures";
test("MmseMocaDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/mmse-moca-cognitive.html");
  await expect(page.getByTestId("cogbands-output")).toContainText('Band:', { timeout: 25_000 });
  await page.getByTestId("cogbands-input-0").fill('31');
  await expect(page.getByTestId("cogbands-error")).toBeVisible();
  await page.getByTestId("cogbands-input-0").fill("22");
  await page.getByTestId("cogbands-tab-moca").click();
  await expect(page.getByTestId("cogbands-output")).toContainText('Band:');
  await page.getByTestId("cogbands-tab-mini-cog").click();
  await expect(page.getByTestId("cogbands-output")).toContainText('Band:');
  await page.getByTestId("cogbands-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Mini-Cog band,Value');
});
