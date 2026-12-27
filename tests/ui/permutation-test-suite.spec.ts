import { expect, test } from "./fixtures";

test("PermutationTestPanel runs exact two-sample and paired tests and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/permutation-test-suite.html");
  await expect(page.getByTestId("perm-diff")).toHaveText("8.000", { timeout: 25_000 });
  await expect(page.getByTestId("perm-method")).toHaveText("Exact");
  await expect(page.getByTestId("perm-iters")).toHaveText("70");
  await expect(page.getByTestId("perm-p")).toHaveText("0.0286");

  await page.getByTestId("perm-mode-select").selectOption("paired");
  await page.getByTestId("perm-a-input").fill("11, 13, 15, 17, 19, 21");
  await page.getByTestId("perm-b-input").fill("10, 11, 12, 13, 14, 15");
  await expect(page.getByTestId("perm-iters")).toHaveText("64");
  await expect(page.getByTestId("perm-p")).toHaveText("0.0313");

  await page.getByTestId("perm-nperm-input").fill("");
  await expect(page.getByTestId("perm-error")).toBeVisible();

  await page.getByTestId("perm-nperm-input").fill("5000");
  await page.getByTestId("perm-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});
