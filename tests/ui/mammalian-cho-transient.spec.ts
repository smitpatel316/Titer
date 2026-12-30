import { expect, test } from "./fixtures";
test("MammalianChoTransientDialog switches tabs, validates vol, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/mammalian-cho-transient.html");
  await expect(page.getByTestId("cho-output")).toContainText("PEI=", { timeout: 25_000 });
  await page.getByTestId("cho-vol").fill("0");
  await expect(page.getByTestId("cho-error")).toBeVisible();
  await page.getByTestId("cho-tab-cho-feed-enhancer").click();
  await expect(page.getByTestId("cho-output")).toContainText("Feed=");
  await page.getByTestId("cho-tab-titer-specific-qp").click();
  await expect(page.getByTestId("cho-output")).toContainText("qP=");
  await page.getByTestId("cho-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("CHO Productivity (q_P),Value");
});
