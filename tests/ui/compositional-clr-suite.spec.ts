import { expect, test } from "./fixtures";

test("CompositionalClrPanel computes CLR, diversity, zero count, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/compositional-clr-suite.html");
  await expect(page.getByTestId("clr-zeros")).toHaveText("1", { timeout: 25_000 });
  const meanDist = Number(await page.getByTestId("clr-mean-dist").textContent());
  expect(meanDist).toBeGreaterThan(0);

  await page.getByTestId("clr-pseudo-input").fill("");
  await expect(page.getByTestId("clr-error")).toBeVisible();

  await page.getByTestId("clr-pseudo-input").fill("0.5");
  await page.getByTestId("clr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText(
    "Sample,Shannon H',Simpson 1−D,Pielou J',CLR(Firmicutes),CLR(Bacteroidetes),CLR(Proteobacteria),CLR(Actinobacteria)",
  );
});
