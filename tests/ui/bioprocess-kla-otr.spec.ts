import { expect, test } from "./fixtures";

test("BioprocessKlaOtrDialog switches tabs, validates kLa, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/bioprocess-kla-otr.html");
  await expect(page.getByTestId("kla-output")).toContainText("600.0 mg/L/h", { timeout: 25_000 });

  await page.getByTestId("kla-tab-power").click();
  await expect(page.getByTestId("kla-output")).toContainText("6.25 W");

  await page.getByTestId("kla-tab-scale-up").click();
  await expect(page.getByTestId("kla-output")).toContainText("P/V ratio: 1.00");

  await page.getByTestId("kla-tab-otr").click();
  await page.getByTestId("kla-value").fill("-5");
  await expect(page.getByTestId("kla-error")).toBeVisible();
  await page.getByTestId("kla-value").fill("120");

  await page.getByTestId("kla-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units");
});
