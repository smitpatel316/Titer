import { expect, test } from "./fixtures";
test("ClsiC28PartitionHarrisPanel decides PARTITION/COMBINE, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-c28-partition-harris.html");
  await expect(page.getByTestId("hb-output")).toContainText("PARTITION", { timeout: 25_000 });
  await page.getByTestId("hb-input").fill("1 2 3\n4 5 6");
  await expect(page.getByTestId("hb-error")).toBeVisible();
  await page.getByTestId("hb-input").fill("10.0 10.2 9.8 10.1 9.9\n15.0 15.3 14.8 15.2 14.9");
  await expect(page.getByTestId("hb-output")).toContainText("z=");
  await page.getByTestId("hb-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("CLSI C28 Harris-Boyd,Value,Decision");
});
