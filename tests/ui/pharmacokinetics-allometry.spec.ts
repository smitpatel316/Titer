import { expect, test } from "./fixtures";

test("PharmacokineticsAllometryDialog edits all 3 tabs live and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/pharmacokinetics-allometry.html");
  await expect(page.getByTestId("allo-hed")).toHaveText("6.00 mg/kg", { timeout: 25_000 });
  await expect(page.getByTestId("allo-mrsd")).toHaveText("0.60 mg/kg");
  await expect(page.getByTestId("allo-total")).toHaveText("36.00 mg");

  await page.getByTestId("allo-tab-allometry").click();
  await expect(page.getByTestId("allo-exp")).toHaveText("0.750");

  await page.getByTestId("allo-tab-mabel").click();
  await expect(page.getByTestId("allo-conc")).toHaveText("0.111 nM");
  await expect(page.getByTestId("allo-mabel")).toHaveText("0.833 µg/kg");

  await page.getByTestId("allo-ro-input").fill("");
  await expect(page.getByTestId("allo-error")).toBeVisible();

  await page.getByTestId("allo-ro-input").fill("10");
  await page.getByTestId("allo-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units / Notes");
});
