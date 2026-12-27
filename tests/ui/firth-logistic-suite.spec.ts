import { expect, test } from "./fixtures";

test("FirthLogisticPanel stabilizes complete separation, validates y, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/firth-logistic-suite.html");
  await expect(page.getByTestId("firth-sep")).toHaveText("Yes", { timeout: 25_000 });
  const b1 = Number((await page.getByTestId("firth-b1").textContent()) ?? "0");
  expect(b1).toBeGreaterThan(0);

  await page.getByTestId("firth-data-input").fill("1, 0\n2, 0.5\n3, 1\n4, 1\n5, 0\n6, 1");
  await expect(page.getByTestId("firth-error")).toBeVisible();

  await page.getByTestId("firth-data-input").fill("1,0\n2,0\n3,0\n4,1\n5,1\n6,1");
  await page.getByTestId("firth-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Firth Estimate,Details");
});
