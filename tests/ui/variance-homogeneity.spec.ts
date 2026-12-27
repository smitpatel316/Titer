import { expect, test } from "./fixtures";

test("VarianceHomogeneityPanel detects unequal vs equal variances and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/variance-homogeneity.html");
  await expect(page.getByTestId("vh-verdict")).toHaveText("Unequal variances", {
    timeout: 25_000,
  });

  await page
    .getByTestId("vh-groups-input")
    .fill("A: 1, 2, 3, 4, 5, 6\nB: 11, 12, 13, 14, 15, 16");
  await expect(page.getByTestId("vh-verdict")).toHaveText("Homogeneous");

  await page.getByTestId("vh-groups-input").fill("");
  await expect(page.getByTestId("vh-error")).toBeVisible();

  await page
    .getByTestId("vh-groups-input")
    .fill("A: 1, 2, 3, 4, 5, 6\nB: 11, 12, 13, 14, 15, 16");
  await page.getByTestId("vh-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Test / Group,Statistic,df,p-value,Notes");
});
