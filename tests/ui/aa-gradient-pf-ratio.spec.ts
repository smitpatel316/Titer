import { expect, test } from "./fixtures";
test("AaGradientPfDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/aa-gradient-pf-ratio.html");
  await expect(page.getByTestId("aagrad-output")).toContainText('A-a=', { timeout: 25_000 });
  await page.getByTestId("aagrad-input-0").fill('0');
  await expect(page.getByTestId("aagrad-error")).toBeVisible();
  await page.getByTestId("aagrad-input-0").fill("80");
  await page.getByTestId("aagrad-tab-pf-ratio").click();
  await expect(page.getByTestId("aagrad-output")).toContainText('P/F=');
  await page.getByTestId("aagrad-tab-oxygenation-index").click();
  await expect(page.getByTestId("aagrad-output")).toContainText('OI=');
  await page.getByTestId("aagrad-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Oxygenation index,Value');
});
