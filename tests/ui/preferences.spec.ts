import { expect, test, type Page } from "@playwright/test";

test.beforeEach(async ({ page }: { page: Page }) => {
  await page.goto("/tests/ui/preferences.html");
});

test("Preferences starts in General and supports keyboard navigation between categories", async ({ page }: { page: Page }) => {
  const opener = page.getByRole("button", { name: "Preferences" });
  await opener.click();
  const preferences = page.getByRole("dialog", { name: "Preferences" });
  const sections = preferences.getByRole("navigation", { name: "Preferences sections" });
  await expect(sections.getByRole("button", { name: "General" })).toHaveAttribute("aria-current", "true");
  await expect(preferences.getByRole("checkbox", { name: "Autosave" })).toBeVisible();
  await expect(preferences.getByRole("heading", { name: "Print" })).toBeHidden();

  const print = sections.getByRole("button", { name: "Print" });
  await print.focus();
  await page.keyboard.press("Enter");
  await expect(print).toHaveAttribute("aria-current", "true");
  await expect(preferences.getByRole("spinbutton", { name: "Scale (%)" })).toBeVisible();
  await expect(preferences.getByRole("checkbox", { name: "Autosave" })).toBeHidden();

  await page.keyboard.press("Escape");
  await expect(preferences).toBeHidden();
  await expect(opener).toBeFocused();
});

test("Page Setup opens Print and retains a setting after reload in a compact window", async ({ page }: { page: Page }) => {
  await page.setViewportSize({ width: 420, height: 600 });
  const pageSetup = page.getByRole("button", { name: "Page Setup" });
  const preferences = page.getByRole("dialog", { name: "Preferences" });
  const print = preferences.getByRole("button", { name: "Print" });
  const scale = preferences.getByRole("spinbutton", { name: "Scale (%)" });

  await pageSetup.click();
  await expect(print).toHaveAttribute("aria-current", "true");
  await expect(print).toBeInViewport();
  await expect(scale).toHaveValue("100");
  await scale.fill("120");
  await preferences.getByRole("button", { name: "Done" }).click();

  await page.reload();
  await pageSetup.click();
  await expect(scale).toHaveValue("120");
  await expect(preferences.getByRole("button", { name: "Done" })).toBeInViewport();
});
