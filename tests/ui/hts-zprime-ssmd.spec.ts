import { expect, test } from "./fixtures";

test("HtsZprimeSsmdDialog computes Z'-factor, SSMD, robust hit calling, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/hts-zprime-ssmd.html");
  await expect(page.getByTestId("hts-zgrade")).toHaveText("Excellent (≥0.5)", { timeout: 25_000 });

  await page.getByTestId("hts-pos").fill("10, 10");
  await expect(page.getByTestId("hts-error")).toBeVisible();
  await page.getByTestId("hts-pos").fill("102, 98, 100, 101, 99");

  await page.getByTestId("hts-tab-ssmd").click();
  await expect(page.getByTestId("hts-sgrade")).toHaveText("Extremely Strong");

  await page.getByTestId("hts-tab-hit").click();
  await expect(page.getByTestId("hts-rhits")).toContainText("2 / 10");
  await page.getByTestId("hts-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Method,Cutoff,Hits / Rate");
});
