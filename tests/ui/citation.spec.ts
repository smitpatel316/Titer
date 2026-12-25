import { expect, test } from "./fixtures";

test("CiteDialog switches APA, Nature, BibTeX, and RIS formats and copies citation", async ({ page }) => {
  await page.addInitScript(() => {
    const win = window as unknown as { __copiedCitation?: string };
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          win.__copiedCitation = text;
        },
      },
    });
  });

  await page.goto("/tests/ui/citation.html");
  await expect(page.getByTestId("cite-output")).toContainText("10.5281/zenodo.24569160");

  await page.getByTestId("cite-tab-bibtex").click();
  await expect(page.getByTestId("cite-output")).toContainText("@software{titer_");
  await page.getByTestId("cite-copy").click();
  await expect(page.getByTestId("cite-copy")).toHaveText("Copied");

  const copied = await page.evaluate(
    () => (window as unknown as { __copiedCitation?: string }).__copiedCitation ?? "",
  );
  expect(copied).toContain("@software{titer_");
  expect(copied).toContain("10.5281/zenodo.24569160");

  await page.getByTestId("cite-tab-ris").click();
  await expect(page.getByTestId("cite-output")).toContainText("TY  - COMP");
  await expect(page.getByTestId("cite-output")).toContainText("ER  -");

  await page.getByTestId("cite-tab-nature").click();
  await expect(page.getByTestId("cite-output")).toContainText("webR v");
});
