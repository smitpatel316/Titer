import { expect, test } from "./fixtures";

test("Caco2PappEffluxDialog switches tabs, validates area, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/caco2-papp-efflux.html");
  await expect(page.getByTestId("caco2-output")).toContainText("ER: 3.00", { timeout: 25_000 });

  await page.getByTestId("caco2-tab-recovery").click();
  await expect(page.getByTestId("caco2-output")).toContainText("Pass");

  await page.getByTestId("caco2-tab-teer").click();
  await expect(page.getByTestId("caco2-output")).toContainText("Intact");

  await page.getByTestId("caco2-tab-papp").click();
  await page.getByTestId("caco2-area").fill("0");
  await expect(page.getByTestId("caco2-error")).toBeVisible();
  await page.getByTestId("caco2-area").fill("0.33");

  await page.getByTestId("caco2-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units / Note");
});
