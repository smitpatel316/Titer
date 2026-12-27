import { expect, test } from "./fixtures";

test("CoxPhSchoenfeldPanel estimates HR/GT test, validates errors, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/cox-ph-schoenfeld-test.html");
  await expect(page.getByTestId("cph-status")).toHaveText("PH Assumption Holds", {
    timeout: 25_000,
  });

  await page.getByTestId("cph-data-input").fill("-1, 1, 0");
  await expect(page.getByTestId("cph-error")).toBeVisible();

  await page
    .getByTestId("cph-data-input")
    .fill("2,1,1\n4,1,1\n5,1,0\n6,1,1\n8,1,1\n12,1,0\n15,1,0\n22,0,0");
  await page.getByTestId("cph-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Estimate,Notes");
});
