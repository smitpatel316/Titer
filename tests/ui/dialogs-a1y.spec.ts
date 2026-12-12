import { expect, test } from "@playwright/test";

test("TestAdvisorDialog exposes dialog semantics, updates branches via keyboard, and closes on Escape", async ({
  page,
}) => {
  await page.goto("/tests/ui/dialogs-a11y.html");
  await page.getByRole("button", { name: "Open Test Advisor" }).click();

  const dialog = page.getByRole("dialog", { name: "Which test should I run?" });
  await expect(dialog).toBeVisible();

  // Dose Groups has 2 populated column datasets, so Two groups is pre-selected on open.
  await expect(dialog.getByRole("button", { name: /^Two groups/ })).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.getByRole("button", { name: "Match table" })).toBeVisible();

  await dialog.getByRole("button", { name: /^Predict an outcome/ }).click();
  await expect(dialog.getByText(/Linear Regression|Multiple Linear Regression|Logistic Regression/i).first()).toBeVisible();

  await dialog.getByRole("button", { name: "Match table" }).click();
  await expect(dialog.getByRole("button", { name: /^Two groups/ })).toHaveAttribute("aria-pressed", "true");

  await dialog.getByRole("button", { name: "Start over" }).click();
  await expect(dialog.getByText("Choose a goal on the left to see matching tests.")).toBeVisible();
  await dialog.getByRole("button", { name: /^Compare groups/ }).focus();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("active-selector")).toHaveText("none");
});

test("ConvertToNestedDialog keeps open on inside clicks, dismisses on Escape and backdrop click", async ({ page }) => {
  await page.goto("/tests/ui/dialogs-a11y.html");
  await page.getByRole("button", { name: "Open Convert To Nested" }).click();

  const dialog = page.getByRole("dialog", { name: /Convert/i });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("aria-modal", "true");

  // Clicking inside the dialog body must NOT close it.
  await dialog.getByText(/Each dataset \(Ctrl, Treated\) becomes a group/i).click();
  await expect(dialog).toBeVisible();

  // Escape dismisses the modal cleanly.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  // Clicking outside on the backdrop also dismisses the modal cleanly.
  await page.getByRole("button", { name: "Open Convert To Nested" }).click();
  await expect(dialog).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(dialog).toBeHidden();
});
