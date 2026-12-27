import { expect, test } from "./fixtures";

test("ElasticNetPanel fits Lasso/Ridge, validates hyperparameters, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/elastic-net-regression.html");
  const r2 = Number((await page.getByTestId("enet-r2").textContent({ timeout: 25_000 })) ?? "0");
  expect(r2).toBeGreaterThan(0.95);
  await expect(page.getByTestId("enet-nonzero")).toContainText("2 / 4");

  await page.getByTestId("enet-lambda").fill("1.5");
  await expect(page.getByTestId("enet-nonzero")).toContainText("1 / 4");

  await page.getByTestId("enet-alpha").fill("1.5");
  await expect(page.getByTestId("enet-error")).toBeVisible();

  await page.getByTestId("enet-alpha").fill("0.5");
  await page.getByTestId("enet-lambda").fill("0.2");
  await page.getByTestId("enet-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Term,Coefficient,Notes");
});
