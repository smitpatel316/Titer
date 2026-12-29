import { expect, test } from "./fixtures";
test("ChildPughMeldDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/child-pugh-meld.html");
  await expect(page.getByTestId("meld-output")).toContainText('MELD=', { timeout: 25_000 });
  await page.getByTestId("meld-input-0").fill('0');
  await expect(page.getByTestId("meld-error")).toBeVisible();
  await page.getByTestId("meld-input-0").fill("2");
  await page.getByTestId("meld-tab-meld-na").click();
  await expect(page.getByTestId("meld-output")).toContainText('MELD-Na=');
  await page.getByTestId("meld-tab-child-pugh").click();
  await expect(page.getByTestId("meld-output")).toContainText('Class');
  await page.getByTestId("meld-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Child-Pugh class,Value');
});
