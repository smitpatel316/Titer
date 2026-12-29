import { expect, test } from "./fixtures";
test("WellsDvtDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/wells-dvt-score.html");
  await expect(page.getByTestId("wellsdvt-output")).toContainText('Band:', { timeout: 25_000 });
  await page.getByTestId("wellsdvt-input-0").fill('10');
  await expect(page.getByTestId("wellsdvt-error")).toBeVisible();
  await page.getByTestId("wellsdvt-input-0").fill("2");
  await page.getByTestId("wellsdvt-tab-three-tier").click();
  await expect(page.getByTestId("wellsdvt-output")).toContainText('Band:');
  await page.getByTestId("wellsdvt-tab-calf").click();
  await expect(page.getByTestId("wellsdvt-output")).toContainText('points');
  await page.getByTestId("wellsdvt-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Wells calf-swelling criterion,Value');
});
