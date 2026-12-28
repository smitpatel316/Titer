import { expect, test } from "./fixtures";

test("MultinomialLogitPanel fits 3-class softmax MLE, validates classes, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/multinomial-logit-suite.html");
  const r2 = Number((await page.getByTestId("mnl-r2").textContent({ timeout: 25_000 })) ?? "0");
  expect(r2).toBeGreaterThan(0.3);

  await page.getByTestId("mnl-data-input").fill("1,0\n2,0\n3,0\n4,1\n5,1\n6,1\n7,0\n8,1\n9,1");
  await expect(page.getByTestId("mnl-error")).toBeVisible();

  await page.getByTestId("mnl-data-input").fill(
    "0,0\n0.5,0\n1,1\n1.5,0\n2,1\n2.5,1\n3,2\n3.5,1\n4,2\n4.5,2\n5,1\n5.5,2",
  );
  await page.getByTestId("mnl-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Class (vs Ref),Intercept,Slope (β1),RRR (exp β1)");
});
