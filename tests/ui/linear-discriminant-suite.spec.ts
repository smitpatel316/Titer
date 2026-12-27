import { expect, test } from "./fixtures";

test("LinearDiscriminantPanel computes D2/Wilks/LOO accuracy, validates errors, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/linear-discriminant-suite.html");
  await expect(page.getByTestId("lda-loo-acc")).toHaveText("100.0%", { timeout: 25_000 });

  await page.getByTestId("lda-data-input").fill("OnlyOne, 1, 2");
  await expect(page.getByTestId("lda-error")).toBeVisible();

  await page
    .getByTestId("lda-data-input")
    .fill("A,1,2\nA,1.5,1.8\nA,2,2.2\nB,5,5\nB,5.5,4.8\nB,4.9,5.3");
  await page.getByTestId("lda-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Feature / Metric,Value,Notes");
});
