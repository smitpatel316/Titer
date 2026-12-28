import { expect, test } from "./fixtures";

test("OrdinalLogisticPanel fits proportional odds, validates levels, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/ordinal-logistic-suite.html");
  const orVal = Number((await page.getByTestId("ord-or").textContent({ timeout: 25_000 })) ?? "0");
  expect(orVal).toBeGreaterThan(2);

  await page.getByTestId("ord-data-input").fill("1, 0\n2, 0\n3, 1\n4, 1\n5, 0\n6, 1\n7, 0\n8, 1\n9, 1");
  await expect(page.getByTestId("ord-error")).toBeVisible();

  await page.getByTestId("ord-data-input").fill(
    "0,0\n0.5,0\n1,1\n1.5,0\n2,1\n2.5,1\n3,1\n3.5,2\n4,1\n4.5,2\n5,2\n5.5,2",
  );
  await expect(page.getByTestId("ord-or")).toBeVisible();
  await page.getByTestId("ord-insert-btn").scrollIntoViewIfNeeded();
  await page.getByTestId("ord-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Estimate,Details");
});
