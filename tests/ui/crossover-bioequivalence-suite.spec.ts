import { expect, test } from "./fixtures";

test("CrossoverBioequivalencePanel computes ABE pass, catches bad sequence, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/crossover-bioequivalence-suite.html");
  await expect(page.getByTestId("be-verdict")).toHaveText("PASS (ABE 80–125%)", {
    timeout: 25_000,
  });

  await page.getByTestId("be-data-input").fill("BAD, 100, 100");
  await expect(page.getByTestId("be-error")).toBeVisible();

  await page
    .getByTestId("be-data-input")
    .fill("RT, 100, 101\nRT, 98, 97\nRT, 110, 112\nTR, 102, 100\nTR, 96, 98\nTR, 111, 109");
  await expect(page.getByTestId("be-gmr")).toBeVisible();
  await page.getByTestId("be-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Estimate,Criterion / Notes");
});
