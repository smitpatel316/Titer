import { expect, test } from "./fixtures";

test("EmpiricalBayesPanel shrinks estimates, validates SE, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/empirical-bayes-shrinkage.html");
  await expect(page.getByTestId("eb-shrink")).toContainText("%", { timeout: 25_000 });

  await page.getByTestId("eb-data-input").fill("A, 1, 0\nB, 2, 0.5\nC, 3, 0.5");
  await expect(page.getByTestId("eb-error")).toBeVisible();

  await page.getByTestId("eb-data-input").fill("A,1.2,0.3\nB,1.5,0.3\nC,1.1,0.3\nD,4.0,1.5");
  await page.getByTestId("eb-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Unit,Observed,SE,EB Mean,EB SD,Shrinkage B");
});
