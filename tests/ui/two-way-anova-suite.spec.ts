import { expect, test } from "./fixtures";

test("TwoWayAnovaPanel computes Type III F-stats and emits ANOVA table", async ({ page }) => {
  await page.goto("/tests/ui/two-way-anova-suite.html");
  await expect(page.getByTestId("twa-fa")).toHaveText("192.00", { timeout: 25_000 });
  await expect(page.getByTestId("twa-fab")).toHaveText("48.00");
  await expect(page.getByTestId("twa-balanced")).toHaveText("Balanced");

  await page.getByTestId("twa-create-table").click();
  await expect(page.locator("#created")).toHaveText(
    "Source,SS (Type III),df,MS,F,p-value,Partial η²",
  );
});
