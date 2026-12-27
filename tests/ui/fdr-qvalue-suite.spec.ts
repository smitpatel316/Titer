import { expect, test } from "./fixtures";

test("FdrQvaluePanel adjusts p-values across methods, updates volcano counts, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/fdr-qvalue-suite.html");
  await expect(page.getByTestId("fdr-pi0")).toHaveText("0.750", { timeout: 25_000 });
  await expect(page.getByTestId("fdr-up-count")).toHaveText("2");
  await expect(page.getByTestId("fdr-down-count")).toHaveText("1");
  await expect(page.getByTestId("fdr-ns-count")).toHaveText("5");

  await page.getByTestId("fdr-method-select").selectOption("by");
  await expect(page.getByTestId("fdr-up-count")).toHaveText("1");

  await page.getByTestId("fdr-method-select").selectOption("storey");
  await expect(page.getByTestId("fdr-up-count")).toHaveText("3");

  await page.getByTestId("fdr-fc-input").fill("2.0");
  await expect(page.getByTestId("fdr-up-count")).toHaveText("1");
  await expect(page.getByTestId("fdr-down-count")).toHaveText("0");

  await page.getByTestId("fdr-data-input").fill("A, 3.0, 0.001\nB, -3.0, 0.002\nC, 0.1, 0.8");
  await expect(page.getByTestId("fdr-up-count")).toHaveText("1");
  await expect(page.getByTestId("fdr-down-count")).toHaveText("1");

  await page.getByTestId("fdr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText(
    "Feature,log2FC,p-value,BH q,BY q,Holm p,Storey q,Call",
  );
});
