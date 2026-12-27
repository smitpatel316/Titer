import { expect, test } from "./fixtures";

test("CountOverdispersionPanel distinguishes ZIP, Poisson, and NB and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/count-overdispersion.html");
  await expect(page.getByTestId("co-recommended")).toHaveText("Zero-Inflated Poisson", {
    timeout: 25_000,
  });

  await page.getByTestId("co-counts-input").fill("1, 2, 2, 3, 3, 3, 4, 4, 5, 3, 2, 4, 3, 2, 4");
  await expect(page.getByTestId("co-recommended")).toHaveText("Poisson");

  await page.getByTestId("co-counts-input").fill("0, 0, 1, 1, 2, 3, 5, 8, 12, 18, 25, 40");
  await expect(page.getByTestId("co-recommended")).toHaveText("Negative Binomial");

  await page.getByTestId("co-counts-input").fill("");
  await expect(page.getByTestId("co-error")).toBeVisible();

  await page.getByTestId("co-counts-input").fill("0, 0, 1, 1, 2, 3, 5, 8, 12, 18, 25, 40");
  await page.getByTestId("co-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Model,LogLik,AIC,BIC,Key Parameters");
});
