import { expect, test } from "./fixtures";
test("FragmentProfilePanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/dna-fragment-size-profile.html");
  await expect(page.getByTestId("fragsize-output")).toContainText('mean=', { timeout: 25_000 });
  await page.getByTestId("fragsize-input").fill('200,abc\n500,30');
  await expect(page.getByTestId("fragsize-error")).toBeVisible();
  await page.getByTestId("fragsize-input").fill('200,10\n1500,60');
  await page.getByTestId("fragsize-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('DNA fragment size profile,Value');
});
