import { expect, test } from "./fixtures";

const BIASED = Array.from({ length: 50 }, (_, i) => String(500 + i)).join(", ");

test("BenfordDigitPanel detects conformity vs bias and emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/benford-digit-audit.html");
  await expect(page.getByTestId("ben-conformity")).toHaveText("Close conformity", {
    timeout: 25_000,
  });

  await page.getByTestId("ben-data-input").fill(BIASED);
  await expect(page.getByTestId("ben-conformity")).toHaveText("Nonconforming");

  await page.getByTestId("ben-data-input").fill("");
  await expect(page.getByTestId("ben-error")).toBeVisible();

  await page.getByTestId("ben-data-input").fill(BIASED);
  await page.getByTestId("ben-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Digit / Summary,Observed,Expected,z / Notes");
});
