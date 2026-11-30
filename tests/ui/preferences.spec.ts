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

test("Print Scale accepts multi-digit percentages typed digit by digit, and Margins can be cleared and retyped (BUG-REPORT #141)", async ({
  page,
}: {
  page: Page;
}) => {
  const pageSetup = page.getByRole("button", { name: "Page Setup" });
  const preferences = page.getByRole("dialog", { name: "Preferences" });
  const scale = preferences.getByRole("spinbutton", { name: "Scale (%)" });
  const margins = preferences.getByRole("spinbutton", { name: "Margins (mm)" });

  await pageSetup.click();
  await expect(scale).toHaveValue("100");
  await expect(margins).toHaveValue("12");

  // Type each percentage digit by digit, committing with Enter, and confirm
  // it sticks across a reload. Pre-fix the Scale field snapped "8" to "50"
  // (then "80" became "500" -> clamped "200"); the Margins field could not
  // be cleared past its last digit.
  for (const percent of ["80", "120", "150"]) {
    await scale.click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type(percent);
    await expect(scale).toHaveValue(percent);
    await page.keyboard.press("Enter");
    await page.reload();
    await pageSetup.click();
    await expect(scale).toHaveValue(percent);
  }

  // Margins: clearing must leave the field empty while editing, not snap
  // back to the last digit; retyping 20 and committing persists it.
  await margins.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await expect(margins).toHaveValue("");
  await page.keyboard.type("20");
  await page.keyboard.press("Enter");
  await page.reload();
  await pageSetup.click();
  await expect(margins).toHaveValue("20");
});
