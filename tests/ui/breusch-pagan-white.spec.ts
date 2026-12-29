import { expect, test } from "./fixtures";
test("BreuschPaganWhitePanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/breusch-pagan-white.html");
  await expect(page.getByTestId("bpwhite-output")).toContainText('BP LM=', { timeout: 25_000 });
  await page.getByTestId("bpwhite-input").fill('1,abc');
  await expect(page.getByTestId("bpwhite-error")).toBeVisible();
  await page.getByTestId("bpwhite-input").fill('1,1.1\n2,1.8\n3,3.3\n4,3.6\n5,5.5\n6,5.4');
  await page.getByTestId("bpwhite-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Breusch-Pagan / White heteroscedasticity,Value');
});
