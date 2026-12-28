import { expect, test } from "./fixtures";

test("ZeroInflatedNbPanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/zero-inflated-nb.html");
  await expect(page.getByTestId("zinb-pi")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("zinb-insert-btn").click();
  await expect(page.locator("#created")).not.toHaveText("none");
  await page.getByTestId("zinb-counts-input").fill("0, 0, 0");
  await expect(page.getByTestId("zinb-error")).toBeVisible();
});
