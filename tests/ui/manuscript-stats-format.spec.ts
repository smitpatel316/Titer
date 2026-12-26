import { expect, test } from "./fixtures";

test("ManuscriptStatsDialog switches adjustment/style, renders CLD, and emits table", async ({ page }) => {
  await page.goto("/tests/ui/manuscript-stats-format.html");
  await expect(page.getByTestId("ms-row-c2")).toContainText("P = 0.001", { timeout: 25_000 });
  await expect(page.getByTestId("ms-cld")).toContainText("Ctrl:");

  await page.getByTestId("ms-style").selectOption("apa");
  await expect(page.getByTestId("ms-row-c2")).toContainText("p = .001");

  await page.getByTestId("ms-adjustment").selectOption("none");
  await expect(page.getByTestId("ms-row-c2")).toContainText("p < .001");

  // Sample data: create stays disabled until the sample is edited (C3).
  await expect(page.getByTestId("ms-create-table")).toBeDisabled();
  const input = page.getByTestId("ms-comparisons-input");
  await input.fill(`${await input.inputValue()}\n`);
  await page.getByTestId("ms-create-table").click();
  await expect(page.locator("#created")).toHaveText(
    "Comparison,Raw p,Adj p (none),Formatted,Stars",
  );
});
