import { expect, test } from "./fixtures";

test("HiddenMarkovPanel decodes 2-state regime switches, validates params, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/hidden-markov-viterbi.html");
  await expect(page.getByTestId("hmm-sw")).toHaveText("2", { timeout: 25_000 });
  await expect(page.getByTestId("hmm-s0")).toHaveText("10");
  await expect(page.getByTestId("hmm-s1")).toHaveText("6");

  await page.getByTestId("hmm-sd0").fill("0");
  await expect(page.getByTestId("hmm-error")).toBeVisible();

  await page.getByTestId("hmm-sd0").fill("0.6");
  await page.getByTestId("hmm-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("t,Observation,Decoded State");
});
