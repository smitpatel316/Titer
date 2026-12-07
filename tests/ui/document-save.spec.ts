import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/tests/ui/document-save.html");
  await page.getByRole("button", { name: "Set up projects" }).click();
  await expect(page.getByText("Alpha | /example/Alpha.hlx | edited")).toBeVisible();
});

test("Save As reads the originating tab after the file picker returns", async ({ page }) => {
  await page.getByRole("button", { name: "Save As" }).click();
  await page.getByRole("button", { name: "Open Beta" }).click();
  await page.getByRole("button", { name: "Choosing save path" }).click();
  await expect(page.getByRole("button", { name: "Writing Alpha" })).toBeVisible();
  await page.getByRole("button", { name: "Writing Alpha" }).click();
  await expect(page.getByText("Save complete")).toBeVisible();
});

test("Save As marks the originating tab saved even when another tab is active", async ({ page }) => {
  await page.getByRole("button", { name: "Save As" }).click();
  await page.getByRole("button", { name: "Choosing save path" }).click();
  await expect(page.getByRole("button", { name: "Writing Alpha" })).toBeVisible();
  await page.getByRole("button", { name: "Open Beta" }).click();
  await page.getByRole("button", { name: "Writing Alpha" }).click();
  await expect(page.getByText("Save complete")).toBeVisible();
  await expect(page.getByText("Beta | /example/Beta.hlx | edited")).toBeVisible();
  await page.getByRole("button", { name: "Open Alpha" }).click();
  await expect(page.getByText("Alpha | /example/saved.hlx | clean")).toBeVisible();
});

test("Revert to Saved reloads only its originating tab", async ({ page }) => {
  page.on("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Revert to Saved" }).click();
  await expect(page.getByRole("button", { name: "Reading Alpha" })).toBeVisible();
  await page.getByRole("button", { name: "Open Beta" }).click();
  await page.getByRole("button", { name: "Reading Alpha" }).click();
  await expect(page.getByText("Revert complete")).toBeVisible();
  await expect(page.getByText("Beta | /example/Beta.hlx | edited")).toBeVisible();
  await page.getByRole("button", { name: "Open Saved Alpha" }).click();
  await expect(page.getByText("Saved Alpha | /example/Alpha.hlx | clean")).toBeVisible();
});

test("Save a Copy writes the originating project without modifying either tab", async ({ page }) => {
  await page.getByRole("button", { name: "Save a Copy" }).click();
  await page.getByRole("button", { name: "Open Beta" }).click();
  await page.getByRole("button", { name: "Choosing save path" }).click();
  await expect(page.getByRole("button", { name: "Writing Alpha" })).toBeVisible();
  await page.getByRole("button", { name: "Writing Alpha" }).click();
  await expect(page.getByText("Copy complete")).toBeVisible();
  await expect(page.getByText("Beta | /example/Beta.hlx | edited")).toBeVisible();
  await page.getByRole("button", { name: "Open Alpha" }).click();
  await expect(page.getByText("Alpha | /example/Alpha.hlx | edited")).toBeVisible();
});

test("Move To retargets only its originating tab", async ({ page }) => {
  await page.getByRole("button", { name: "Move To" }).click();
  await page.getByRole("button", { name: "Open Beta" }).click();
  await page.getByRole("button", { name: "Choosing move folder" }).click();
  await expect(page.getByRole("button", { name: "Moving Alpha" })).toBeVisible();
  await page.getByRole("button", { name: "Moving Alpha" }).click();
  await expect(page.getByText("Move complete")).toBeVisible();
  await expect(page.getByText("Beta | /example/Beta.hlx | edited")).toBeVisible();
  await page.getByRole("button", { name: "Open Alpha" }).click();
  await expect(page.getByText("Alpha | /example/moved/Alpha.hlx | edited")).toBeVisible();
});

test("Rename retargets only its originating tab", async ({ page }) => {
  await page.getByRole("button", { name: "Rename" }).click();
  await page.getByRole("button", { name: "Open Beta" }).click();
  await expect(page.getByRole("button", { name: "Moving Alpha" })).toBeVisible();
  await page.getByRole("button", { name: "Moving Alpha" }).click();
  await expect(page.getByText("Rename complete")).toBeVisible();
  await expect(page.getByText("Beta | /example/Beta.hlx | edited")).toBeVisible();
  await page.getByRole("button", { name: "Open Alpha" }).click();
  await expect(page.getByText("Alpha | /example/Alpha2.hlx | edited")).toBeVisible();
});
