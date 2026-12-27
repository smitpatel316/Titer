import { expect, test } from "./fixtures";

const NO_MED_CSV = [
  "X, M, Y",
  "-4, 2, 2.3",
  "-3, -3, 3.7",
  "-2, 1, 6.3",
  "-1, 4, 7.7",
  "0, -2, 10.3",
  "0, 2, 9.7",
  "1, -4, 12.3",
  "2, -1, 13.7",
  "3, 3, 16.3",
  "4, -2, 17.7",
].join("\n");

test("MediationAnalysisPanel detects mediation, switches to no mediation, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/mediation-analysis.html");
  const indirect = Number(await page.getByTestId("med-indirect").textContent({ timeout: 25_000 }));
  expect(indirect).toBeCloseTo(1.02, 1);
  await expect(page.getByTestId("med-type")).toHaveText("Full mediation");

  await page.getByTestId("med-data-input").fill(NO_MED_CSV);
  await expect(page.getByTestId("med-type")).toHaveText("No mediation");

  await page.getByTestId("med-nboot-input").fill("");
  await expect(page.getByTestId("med-error")).toBeVisible();

  await page.getByTestId("med-nboot-input").fill("1000");
  await page.getByTestId("med-insert-btn").click();
  await expect(page.locator("#created")).toHaveText(
    "Path / Effect,Estimate,SE,Stat / CI,p-value,Significant",
  );
});
