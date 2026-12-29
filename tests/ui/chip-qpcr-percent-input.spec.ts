import { expect, test } from "./fixtures";
test("ChipQpcrPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/chip-qpcr-percent-input.html");
  await expect(page.getByTestId("chipqpcr-output")).toContainText('% input=', { timeout: 25_000 });
  await page.getByTestId("chipqpcr-input").fill('28,abc,34');
  await expect(page.getByTestId("chipqpcr-error")).toBeVisible();
  await page.getByTestId("chipqpcr-input").fill('28,30,34');
  await page.getByTestId("chipqpcr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('ChIP-qPCR percent input,Value');
});
