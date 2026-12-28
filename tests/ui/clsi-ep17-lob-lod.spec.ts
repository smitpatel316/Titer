import { expect, test } from "./fixtures";

test("ClsiEp17LobLodPanel computes parametric & nonparametric LoB/LoD, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/clsi-ep17-lob-lod.html");
  const lod = Number((await page.getByTestId("ep17-lod-p").textContent({ timeout: 25_000 })) ?? "0");
  const lob = Number((await page.getByTestId("ep17-lob-p").textContent()) ?? "0");
  expect(lod).toBeGreaterThan(lob);

  await page.getByTestId("ep17-blanks").fill("0.1, 0.2, 0.3");
  await expect(page.getByTestId("ep17-error")).toBeVisible();

  await page.getByTestId("ep17-blanks").fill("0.10, 0.12, 0.08, 0.11, 0.09, 0.13, 0.10, 0.11, 0.09, 0.12");
  await page.getByTestId("ep17-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Parametric,Nonparametric (EP17)");
});
