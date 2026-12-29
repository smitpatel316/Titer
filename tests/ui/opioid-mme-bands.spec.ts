import { expect, test } from "./fixtures";
test("OpioidMmeDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/opioid-mme-bands.html");
  await expect(page.getByTestId("opioidmme-output")).toContainText('Band:', { timeout: 25_000 });
  await page.getByTestId("opioidmme-input-0").fill('-1');
  await expect(page.getByTestId("opioidmme-error")).toBeVisible();
  await page.getByTestId("opioidmme-input-0").fill("60");
  await page.getByTestId("opioidmme-tab-oxycodone").click();
  await expect(page.getByTestId("opioidmme-output")).toContainText('Band:');
  await page.getByTestId("opioidmme-tab-hydrocodone").click();
  await expect(page.getByTestId("opioidmme-output")).toContainText('Band:');
  await page.getByTestId("opioidmme-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Hydrocodone to MME,Value');
});
