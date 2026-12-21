import { expect, test } from "./fixtures";

test("Copy Markdown copies GFM analysis results and updates button label", async ({ page }) => {
  await page.addInitScript(() => {
    const win = window as unknown as { __copiedMarkdown?: string };
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          win.__copiedMarkdown = text;
        },
      },
    });
  });

  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto("/tests/ui/results-markdown.html");

  const btn = page.getByTestId("copy-results-markdown");
  await expect(btn).toBeVisible();
  await expect(btn).toHaveText("Copy Markdown");

  await btn.click();
  await expect(btn).toHaveText("Copied Markdown");

  const copied = await page.evaluate(
    () => (window as unknown as { __copiedMarkdown?: string }).__copiedMarkdown ?? "",
  );
  expect(copied).toContain("# Unpaired t test");
  expect(copied).toContain("## Summary Statistics");
  expect(copied).toContain("| Metric | Value |");
  expect(copied).toContain("| P value |");
  expect(copied).toContain("## Group Descriptives");
  expect(copied).toContain("| Control | 5 |");
  expect(copied).toContain("## Assumption Checks");
  expect(copied).toContain("## Notes");
});
