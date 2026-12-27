import { expect, test } from "./fixtures";

test("PathAnalysisPanel estimates serial indirect & SRMR, switches mode, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/path-analysis-sem.html");
  const ind = Number((await page.getByTestId("sem-indirect").textContent({ timeout: 25_000 })) ?? "0");
  expect(ind).toBeGreaterThan(0.3);

  await page.getByTestId("sem-mode-select").selectOption("saturated");
  await expect(page.getByTestId("sem-srmr")).toHaveText("0.0000");

  await page.getByTestId("sem-data-input").fill("1, 2, 3");
  await expect(page.getByTestId("sem-error")).toBeVisible();

  await page
    .getByTestId("sem-data-input")
    .fill("-1.5,-1.3,-1.1,-1.4\n-1.1,-0.8,-0.9,-0.9\n-0.7,-0.6,-0.4,-0.7\n-0.3,-0.1,-0.2,-0.2\n0,0.2,0.1,0.1\n0.3,0.1,0.3,0.2\n0.7,0.6,0.5,0.6\n1.0,0.9,0.7,0.8");
  await page.getByTestId("sem-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Path,Std. Beta (β),Node R²");
});
