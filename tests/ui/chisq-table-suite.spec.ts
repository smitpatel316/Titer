import { expect, test } from "./fixtures";

test("ChisqTablePanel analyzes R×C contingency, emits residuals, and runs Goodness-of-Fit", async ({ page }) => {
  await page.goto("/tests/ui/chisq-table-suite.html");
  await expect(page.getByTestId("cs-p")).toHaveText("< 0.0001", { timeout: 25_000 });
  await expect(page.getByTestId("cs-v")).toContainText("0.");

  const rcInput = page.getByTestId("cs-rc-input");
  await rcInput.fill("30, 10, 5\n10, 20, 25\n5, 15, 31");
  const create = page.getByTestId("cs-create-table");
  await expect(create).toBeEnabled();
  await create.scrollIntoViewIfNeeded();
  await create.click();
  await expect(page.locator("#created")).toHaveText("Row,C1 (Adj Res),C2 (Adj Res),C3 (Adj Res)");

  await page.getByTestId("cs-tab-gof").click();
  await expect(page.getByTestId("gof-chi2")).toContainText("0.");
});
