import { expect, test } from "./fixtures";

test("BivariateCopulaPanel computes Kendall tau, fits copula families, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/bivariate-copula-kendall.html");
  const tau = Number((await page.getByTestId("cop-tau").textContent({ timeout: 25_000 })) ?? "0");
  expect(tau).toBeGreaterThan(0.7);

  await page.getByTestId("cop-data-input").fill("1,1\n2,2\n3,3");
  await expect(page.getByTestId("cop-error")).toBeVisible();

  await page.getByTestId("cop-data-input").fill(
    "1,1\n2,2.1\n3,2.9\n4,4.2\n5,4.9\n6,6.1\n7,8.0\n8,7.2",
  );
  await page.getByTestId("cop-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Copula,Param,Log-Lik,AIC,Tail λL / λU");
});
