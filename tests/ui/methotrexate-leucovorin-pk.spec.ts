import { expect, test } from "./fixtures";
test("MethotrexateLeucovorinPkDialog switches tabs, validates C1, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/methotrexate-leucovorin-pk.html");
  await expect(page.getByTestId("mtx-output")).toContainText("t1/2=7.22 hr", { timeout: 25_000 });
  await page.getByTestId("mtx-c1").fill("0");
  await expect(page.getByTestId("mtx-error")).toBeVisible();
  await page.getByTestId("mtx-c1").fill("10");
  await page.getByTestId("mtx-tab-mtx-nomogram-risk").click();
  await expect(page.getByTestId("mtx-output")).toContainText("Thr=1.00 µM");
  await page.getByTestId("mtx-tab-leucovorin-rescue-dose").click();
  await expect(page.getByTestId("mtx-output")).toContainText("Dose=180 mg");
  await page.getByTestId("mtx-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Leucovorin Rescue Estimate,Value");
});
