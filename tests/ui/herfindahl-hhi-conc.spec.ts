import { expect, test } from "./fixtures";

test("HerfindahlHhiConcPanel computes HHI and H*, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/herfindahl-hhi-conc.html");
  await expect(page.getByTestId("herfindahl-hhi-conc-panel")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("hhi-output")).toContainText("HHI=");
  await page.getByTestId("hhi-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Entity shares or counts").fill("0 0");
  await expect(page.getByTestId("hhi-error")).toBeVisible();
});
