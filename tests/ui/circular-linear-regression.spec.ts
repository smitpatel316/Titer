import { expect, test } from "./fixtures";

test("CircularLinearPanel recovers amplitude & acrophase, validates errors, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/circular-linear-regression.html");
  await expect(page.getByTestId("cl-amp")).toHaveText("4.00", { timeout: 25_000 });
  await expect(page.getByTestId("cl-acrophase")).toHaveText("60.0°");

  await page.getByTestId("cl-data-input").fill("0, 5\n90, 5\n180, 5\n270, 5\n360, 5");
  await expect(page.getByTestId("cl-error")).toBeVisible();

  await page
    .getByTestId("cl-data-input")
    .fill("0, 12\n45, 13.86\n90, 13.46\n180, 8\n270, 6.54");
  await page.getByTestId("cl-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Estimate,Notes");
});
