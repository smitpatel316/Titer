import { expect, test } from "./fixtures";

test("LocaleSelect switches en -> de -> es -> zh and updates localized labels/numbers", async ({ page }) => {
  await page.goto("/tests/ui/i18n-format.html");
  await expect(page.locator("#export-title")).toHaveText("Export Graph");
  await expect(page.locator("#num")).toHaveText("1,234.5");

  await page.locator("#locale-select").selectOption("de");
  await expect(page.locator("#export-title")).toHaveText("Diagramm exportieren");
  await expect(page.locator("#num")).toHaveText("1.234,5");

  await page.locator("#locale-select").selectOption("es");
  await expect(page.locator("#export-title")).toHaveText("Exportar gráfico");

  await page.locator("#locale-select").selectOption("zh");
  await expect(page.locator("#export-title")).toHaveText("导出图表");
});
