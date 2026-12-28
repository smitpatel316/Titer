import { expect, test } from "./fixtures";

test("NonparamEquivalenceTostPanel computes HL TOST equivalence, validates margin, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/nonparam-equivalence-tost.html");
  await expect(page.getByTestId("npt-verdict")).toHaveText("Equivalent", { timeout: 25_000 });

  await page.getByTestId("npt-margin").fill("0");
  await expect(page.getByTestId("npt-error")).toBeVisible();
  await page.getByTestId("npt-margin").fill("0.5");

  await page.getByTestId("npt-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Detail");
});
