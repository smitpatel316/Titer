import { expect, test } from "./fixtures";

test("FleissKappaRaterPanel computes kappa, validates rater sum, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/fleiss-kappa-rater.html");
  await expect(page.getByTestId("fleiss-output")).toContainText("Fleiss' κ", { timeout: 25_000 });

  await page.getByTestId("fleiss-input").fill("2,3\n1,3");
  await expect(page.getByTestId("fleiss-error")).toBeVisible();

  await page.getByTestId("fleiss-input").fill("0,0,5\n5,0,0\n0,5,0");
  await page.getByTestId("fleiss-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Detail");
});
