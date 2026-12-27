import { expect, test } from "./fixtures";

test("PermanovaDistancePanel separates groups, switches metric, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/permanova-distance-suite.html");
  const r2 = Number(((await page.getByTestId("pm-r2").textContent({ timeout: 25_000 })) ?? "").replace("%", ""));
  expect(r2).toBeGreaterThan(70);

  await page.getByTestId("pm-metric-select").selectOption("euclidean");
  const r2Euc = Number(((await page.getByTestId("pm-r2").textContent()) ?? "").replace("%", ""));
  expect(r2Euc).toBeGreaterThan(70);

  const orig = await page.getByTestId("pm-data-input").inputValue();
  await page.getByTestId("pm-data-input").fill("");
  await expect(page.getByTestId("pm-error")).toBeVisible();

  await page.getByTestId("pm-data-input").fill(orig);
  await page.getByTestId("pm-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Source,df,SS,Pseudo-F,R² / p-value");
});
