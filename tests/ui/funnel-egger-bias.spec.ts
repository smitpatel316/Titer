import { expect, test } from "./fixtures";

test("FunnelEggerBiasPanel computes Egger, Begg & Trim-and-Fill, validates input, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/funnel-egger-bias.html");
  const k0 = Number((await page.getByTestId("fun-k0").textContent({ timeout: 25_000 })) ?? "0");
  expect(k0).toBeGreaterThanOrEqual(1);

  await page.getByTestId("fun-data-input").fill("S1,0.1,0.2\nS2,0.2,0.2\nS3,0.3,0.2");
  await expect(page.getByTestId("fun-error")).toBeVisible();

  await page.getByTestId("fun-data-input").fill(
    "S1,0.1,0.1\nS2,0.2,0.15\nS3,0.3,0.2\nS4,0.4,0.25\nS5,0.5,0.3",
  );
  await page.getByTestId("fun-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Estimate,p-value / Detail");
});
