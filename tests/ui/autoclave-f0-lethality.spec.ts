import { expect, test } from "./fixtures";
test("AutoclaveF0LethalityDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/autoclave-f0-lethality.html");
  await expect(page.getByTestId("autoclave-output")).toContainText('F0=', { timeout: 25_000 });
  await page.getByTestId("autoclave-input-0").fill('60');
  await expect(page.getByTestId("autoclave-error")).toBeVisible();
  await page.getByTestId("autoclave-input-0").fill("121.1");
  await page.getByTestId("autoclave-tab-log-reduction").click();
  await expect(page.getByTestId("autoclave-output")).toContainText('LR=');
  await page.getByTestId("autoclave-tab-required-time").click();
  await expect(page.getByTestId("autoclave-output")).toContainText('Hold=');
  await page.getByTestId("autoclave-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Autoclave required hold time,Value');
});
