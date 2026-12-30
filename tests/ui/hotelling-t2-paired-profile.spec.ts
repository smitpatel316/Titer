import { expect, test } from "./fixtures";
test("HotellingT2PairedProfilePanel computes T2 & p, validates matrix, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/hotelling-t2-paired-profile.html");
  await expect(page.getByTestId("ht2-output")).toContainText("T²=", { timeout: 25_000 });
  await page.getByTestId("ht2-input").fill("NaN,2\n3,4\n5,6\n7,8");
  await expect(page.getByTestId("ht2-error")).toBeVisible();
  await page.getByTestId("ht2-input").fill("t1,t2,t3\n10,14,19\n12,15,21\n9,13,18\n11,16,22\n13,17,24");
  await page.getByTestId("ht2-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Hypothesis,Statistic,F / p-value");
});
