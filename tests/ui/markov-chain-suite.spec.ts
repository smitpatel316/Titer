import { expect, test } from "./fixtures";

test("MarkovChainPanel computes stationary distribution & MFPT, rejects bad matrix, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/markov-chain-suite.html");
  await expect(page.getByTestId("mc-pi")).toContainText("0.4", { timeout: 25_000 });

  await page.getByTestId("mc-matrix-input").fill("1, 0\n0, 1");
  await expect(page.getByTestId("mc-error")).toBeVisible();

  await page.getByTestId("mc-matrix-input").fill("0.8, 0.2\n0.5, 0.5");
  await expect(page.getByTestId("mc-m11")).toHaveText("1.40");
  await page.getByTestId("mc-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("State,Stationary π,Mean Return M_ii");
});
