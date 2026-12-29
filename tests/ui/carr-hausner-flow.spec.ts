import { expect, test } from "./fixtures";
test("CarrHausnerFlowDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/carr-hausner-flow.html");
  await expect(page.getByTestId("carr-output")).toContainText('Carr=', { timeout: 25_000 });
  await page.getByTestId("carr-input-0").fill('0');
  await expect(page.getByTestId("carr-error")).toBeVisible();
  await page.getByTestId("carr-input-0").fill("0.625");
  await page.getByTestId("carr-tab-angle-of-repose").click();
  await expect(page.getByTestId("carr-output")).toContainText('Angle=');
  await page.getByTestId("carr-tab-tapped-from-carr").click();
  await expect(page.getByTestId("carr-output")).toContainText('Tapped=');
  await page.getByTestId("carr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Tapped density from Carr index,Value');
});
