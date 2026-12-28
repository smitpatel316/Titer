import { expect, test } from "./fixtures";

test("DemingPassingBablokPanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/deming-passing-bablok.html");
  await expect(page.getByTestId("dpb-pb")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("dpb-insert-btn").click();
  await expect(page.locator("#created")).not.toHaveText("none");
  await page.getByTestId("dpb-pairs-input").fill("1, 2");
  await expect(page.getByTestId("dpb-error")).toBeVisible();
});
