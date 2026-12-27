import { expect, test } from "./fixtures";

test("ElectrophysiologyPatchDialog edits all 3 tabs live and emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/electrophysiology-patch.html");
  await expect(page.getByTestId("ep-vmem")).toHaveText("-32.25 mV", { timeout: 25_000 });

  await page.getByTestId("ep-comp").fill("0");
  await expect(page.getByTestId("ep-clamp-warning")).toBeVisible();

  await page.getByTestId("ep-tab-rc").click();
  await expect(page.getByTestId("ep-taum")).toHaveText("5.00 ms");
  await page.getByTestId("ep-cm").fill("50");
  await expect(page.getByTestId("ep-taum")).toHaveText("10.00 ms");

  await page.getByTestId("ep-tab-cable").click();
  await expect(page.getByTestId("ep-lambda")).toHaveText("816.5 µm");
  await page.getByTestId("ep-diam").fill("8.0");
  await expect(page.getByTestId("ep-lambda")).toHaveText("1633.0 µm");

  await page.getByTestId("ep-diam").fill("");
  await expect(page.getByTestId("ep-error")).toBeVisible();

  await page.getByTestId("ep-diam").fill("8.0");
  await page.getByTestId("ep-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Value,Units");
});
