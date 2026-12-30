import { expect, test } from "./fixtures";
test("FlucytosineTdmPkDialog switches tabs, validates peak, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/flucytosine-tdm-pk.html");
  await expect(page.getByTestId("5fc-output")).toContainText("Therapeutic", { timeout: 25_000 });
  await page.getByTestId("5fc-peak").fill("-5");
  await expect(page.getByTestId("5fc-error")).toBeVisible();
  await page.getByTestId("5fc-peak").fill("55");
  await page.getByTestId("5fc-tab-flucytosine-renal-interval").click();
  await expect(page.getByTestId("5fc-output")).toContainText("q12h");
  await page.getByTestId("5fc-tab-flucytosine-weight-dose").click();
  await expect(page.getByTestId("5fc-output")).toContainText("Dose=1750 mg");
  await page.getByTestId("5fc-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Flucytosine Weight Dosing,Value");
});
