import { expect, test } from "./fixtures";

test("SimonTwoStageTrialPanel computes Optimal/Minimax, validates rates, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/simon-two-stage-trial.html");
  await expect(page.getByTestId("simon-output")).toContainText("Optimal Design", { timeout: 25_000 });
  await expect(page.getByTestId("simon-output")).toContainText("Minimax Design");

  await page.getByTestId("simon-p0").fill("0.5");
  await expect(page.getByTestId("simon-error")).toBeVisible();
  await page.getByTestId("simon-p0").fill("0.2");

  await page.getByTestId("simon-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Design,r1/n1,r/N,PET(p₀),EN(p₀),Type I α,Power");
});
