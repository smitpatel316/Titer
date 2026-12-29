import { expect, test } from "./fixtures";
test("BenzoEquivDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/benzodiazepine-equivalents.html");
  await expect(page.getByTestId("benzoequiv-output")).toContainText('Band:', { timeout: 25_000 });
  await page.getByTestId("benzoequiv-input-0").fill('-1');
  await expect(page.getByTestId("benzoequiv-error")).toBeVisible();
  await page.getByTestId("benzoequiv-input-0").fill("1");
  await page.getByTestId("benzoequiv-tab-clonazepam").click();
  await expect(page.getByTestId("benzoequiv-output")).toContainText('Band:');
  await page.getByTestId("benzoequiv-tab-lorazepam").click();
  await expect(page.getByTestId("benzoequiv-output")).toContainText('Band:');
  await page.getByTestId("benzoequiv-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Lorazepam to diazepam equivalent,Value');
});
