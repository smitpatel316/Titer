import { expect, test } from "./fixtures";

test("DecisionCurvePanel evaluates net benefit, updates threshold live, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/decision-curve-suite.html");
  await expect(page.getByTestId("dca-status")).toHaveText("Net Benefit", { timeout: 25_000 });
  const nia = Number(await page.getByTestId("dca-nia").textContent());
  expect(nia).toBeGreaterThan(0);

  await page.getByTestId("dca-pt-input").fill("");
  await expect(page.getByTestId("dca-error")).toBeVisible();

  await page.getByTestId("dca-pt-input").fill("0.20");
  await page.getByTestId("dca-insert-btn").click();
  await expect(page.locator("#created")).toHaveText(
    "Threshold,NB (Model),NB (Treat All),NB (Treat None),NIA / 100",
  );
});
