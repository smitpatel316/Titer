import { expect, test } from "./fixtures";
test("PcrMasterMixPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/pcr-master-mix.html");
  await expect(page.getByTestId("mastermix-output")).toContainText('total=', { timeout: 25_000 });
  await page.getByTestId("mastermix-input").fill('24,abc\n12.5');
  await expect(page.getByTestId("mastermix-error")).toBeVisible();
  await page.getByTestId("mastermix-input").fill('24,10\n12.5\n1\n1\n9.5');
  await page.getByTestId("mastermix-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('PCR master mix,Value');
});
