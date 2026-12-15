import { expect, test, type Page } from "./fixtures";

// L2 dialogs lane: every dialog class driven keyboard-only.
// Contract: opens with focus inside on the safest control, Tab/Shift-Tab
// trapped inside, Esc closes, focus RETURNS to the invoker on every
// close path, aria-modal + labelledby present, background unreachable.

/** Focus the invoker, open with Enter (real keyboard path), return it. */
async function openWithKeyboard(page: Page, invokerName: string) {
  const invoker = page.getByRole("button", { name: invokerName });
  await invoker.focus();
  await page.keyboard.press("Enter");
  return invoker;
}

/** Assert focus never reaches the invoker/background across many Tabs. */
async function expectTrapped(page: Page, dialog: ReturnType<Page["getByRole"]>, invokerName: string) {
  for (let i = 0; i < 14; i++) await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: invokerName })).not.toBeFocused();
  const inside = await dialog.evaluate((el) => el.contains(document.activeElement));
  expect(inside, "focus stays inside the dialog after Tab x14").toBe(true);
  for (let i = 0; i < 14; i++) await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("button", { name: invokerName })).not.toBeFocused();
  const insideBack = await dialog.evaluate((el) => el.contains(document.activeElement));
  expect(insideBack, "focus stays inside the dialog after Shift+Tab x14").toBe(true);
}

test("shared Dialog (Rename): focus starts in the name field, Tab trapped, Esc closes and returns focus", async ({ page }) => {
  await page.goto("/tests/ui/dialogs-a11y.html");
  const invoker = await openWithKeyboard(page, "Open Rename");
  const dialog = page.getByRole("dialog", { name: "Rename Project" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  // Safest initial control: the text field (autoFocus), never Rename/Cancel.
  await expect(dialog.getByLabel("Name")).toBeFocused();
  await expectTrapped(page, dialog, "Open Rename");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(invoker).toBeFocused();
});

test("shared Dialog (Rename): opened without invoker focus, Esc returns focus to the invoker, not stale focus", async ({ page }) => {
  await page.goto("/tests/ui/dialogs-a11y.html");
  // Stale focus elsewhere; open without focusing the invoker (WebKit
  // mouse clicks do not focus buttons; programmatic click() neither).
  await page.getByRole("button", { name: "Open Test Advisor" }).focus();
  await page.evaluate(() => {
    Array.from(document.querySelectorAll("button"))
      .find((b) => b.textContent?.trim() === "Open Rename")
      ?.click();
  });
  const dialog = page.getByRole("dialog", { name: "Rename Project" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Open Rename" })).toBeFocused();
});

test("ConvertToNestedDialog: opened without invoker focus, Esc returns focus to the invoker", async ({ page }) => {
  await page.goto("/tests/ui/dialogs-a11y.html");
  await page.getByRole("button", { name: "Open Test Advisor" }).focus();
  await page.evaluate(() => {
    Array.from(document.querySelectorAll("button"))
      .find((b) => b.textContent?.trim() === "Open Convert To Nested")
      ?.click();
  });
  const dialog = page.getByRole("dialog", { name: "Convert to Nested" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Open Convert To Nested" })).toBeFocused();
});

test("UniversalModal list: first row focused, arrows move, Esc closes and returns focus", async ({ page }) => {
  await page.goto("/tests/ui/dialogs-a11y.html");
  const invoker = await openWithKeyboard(page, "Open Universal List");
  const dialog = page.getByRole("dialog", { name: "Pick a dataset" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Alpha" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(dialog.getByRole("button", { name: "Beta" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(invoker).toBeFocused();
});

test("ConvertToNestedDialog: Tab trapped inside, Esc closes, focus returns to invoker", async ({ page }) => {
  await page.goto("/tests/ui/dialogs-a11y.html");
  const invoker = await openWithKeyboard(page, "Open Convert To Nested");
  const dialog = page.getByRole("dialog", { name: "Convert to Nested" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  await expectTrapped(page, dialog, "Open Convert To Nested");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(invoker).toBeFocused();
});

test("ConvertNestedImportDialog: Tab trapped inside, Esc closes, focus returns to invoker", async ({ page }) => {
  await page.goto("/tests/ui/dialogs-a11y.html");
  const invoker = await openWithKeyboard(page, "Open Convert Nested Import");
  const dialog = page.getByRole("dialog", { name: "Convert Imported Nested Table" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  await expectTrapped(page, dialog, "Open Convert Nested Import");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(invoker).toBeFocused();
});

test("StartupGuideDialog: Tab trapped (incl. help-step link), Esc closes and returns focus", async ({ page }) => {
  await page.goto("/tests/ui/dialogs-a11y.html");
  const invoker = await openWithKeyboard(page, "Open Startup Guide");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  await expectTrapped(page, dialog, "Open Startup Guide");
  // Advance to the last (help) step with the keyboard: focus Next, Space.
  await dialog.getByRole("button", { name: "Next" }).focus();
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Space");
    const done = dialog.getByRole("button", { name: "Done" });
    if (await done.isVisible().catch(() => false)) break;
    await dialog.getByRole("button", { name: "Next" }).focus();
  }
  await expect(dialog.getByRole("button", { name: "Done" })).toBeVisible();
  await expectTrapped(page, dialog, "Open Startup Guide");
  // Focus the mailto link, Tab must wrap inside, not escape to the page.
  const link = dialog.getByRole("link");
  if (await link.isVisible()) {
    await link.focus();
    await page.keyboard.press("Tab");
    await expect(invoker).not.toBeFocused();
    const inside = await dialog.evaluate((el) => el.contains(document.activeElement));
    expect(inside, "Tab from the help link stays inside the guide").toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(invoker).toBeFocused();
});

test("BackupRecoveryDialog: alertdialog semantics, Tab trapped, Esc keeps file and returns focus", async ({ page }) => {
  await page.goto("/tests/ui/dialogs-a11y.html");
  const invoker = await openWithKeyboard(page, "Open Backup Recovery");
  const dialog = page.getByRole("alertdialog", { name: "Restore a newer backup?" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  // Safest: initial focus is the panel itself, never Discard/Restore.
  await expect(page.getByRole("button", { name: "Discard backup" })).not.toBeFocused();
  await expect(page.getByRole("button", { name: "Restore backup" })).not.toBeFocused();
  await expectTrapped(page, dialog, "Open Backup Recovery");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("recovery-choice")).toHaveText("keep");
  await expect(invoker).toBeFocused();
});

test("ImportDialog: Tab trapped inside, Esc cancels and returns focus to invoker", async ({ page }) => {
  await page.goto("/tests/ui/dialogs-a11y.html");
  const invoker = await openWithKeyboard(page, "Open Import Choices");
  const dialog = page.getByRole("dialog", { name: "Import and Paste Special Choices" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  await expectTrapped(page, dialog, "Open Import Choices");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("import-result")).toHaveText("cancelled");
  await expect(invoker).toBeFocused();
});
