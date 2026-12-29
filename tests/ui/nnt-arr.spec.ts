import { expect, test } from "./fixtures";
test("NntArrPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/nnt-arr.html");
  await expect(page.getByTestId("nntarr-output")).toContainText('ARR=', { timeout: 25_000 });
  await page.getByTestId("nntarr-input").fill('abc,0.1');
  await expect(page.getByTestId("nntarr-error")).toBeVisible();
  await page.getByTestId("nntarr-input").fill('0.2,0.1');
  await page.getByTestId("nntarr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('NNT from event rates,Value');
});
