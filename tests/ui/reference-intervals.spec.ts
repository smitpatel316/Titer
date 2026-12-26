import { expect, test } from "./fixtures";

test("ReferenceIntervalsPanel computes CLSI intervals and emits table", async ({ page }) => {
  await page.goto("/tests/ui/reference-intervals.html");
  await expect(page.getByTestId("ri-n")).toHaveText("125", { timeout: 25_000 });
  await expect(page.getByTestId("ri-dixon")).toHaveText("None");
  await expect(page.getByTestId("ri-np-range")).toContainText("–");

  await page.getByTestId("ri-create-table").click();
  await expect(page.locator("#created")).toHaveText(
    "Method,Lower Limit,Lower 90% CI,Upper Limit,Upper 90% CI,Notes",
  );
});
