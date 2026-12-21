import { expect, test } from "./fixtures";

test("InfoSheetView edits constants and notes, and FloatingNotesLayer adds, edits, recolors, and deletes notes", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto("/tests/ui/notes-info-search.html");

  const notesArea = page.getByLabel("Info sheet notes");
  await expect(notesArea).toHaveValue("Initial protocol");
  await notesArea.fill("Updated buffer note");
  await expect(notesArea).toHaveValue("Updated buffer note");

  await page.getByRole("button", { name: "Add constant" }).click();
  await page.getByLabel("Constant 2 name").fill("Temp");
  await page.getByLabel("Constant 2 value").fill("37 C");

  const stored = JSON.parse((await page.getByTestId("info-json").textContent()) ?? "{}") as {
    notes: string;
    constants: { name: string; value: string }[];
  };
  expect(stored.notes).toBe("Updated buffer note");
  expect(stored.constants).toHaveLength(2);
  expect(stored.constants[1]?.name).toBe("Temp");
  expect(stored.constants[1]?.value).toBe("37 C");

  // Add a floating note, edit its text, change its color to green, then delete it.
  await page.getByRole("button", { name: "Add note" }).click();
  const note = page.getByRole("note").first();
  await expect(note).toBeVisible();

  await note.locator("[data-note-text]").click();
  const noteInput = note.getByLabel("Note text");
  await noteInput.fill("Check pH before run");
  await noteInput.blur();
  await expect(note.locator("[data-note-text]")).toHaveText("Check pH before run");

  const greenBtn = note.getByRole("button", { name: "Note color green" });
  await greenBtn.click();
  await expect(greenBtn).toHaveAttribute("aria-pressed", "true");

  await note.getByRole("button", { name: "Delete note" }).click();
  await expect(page.getByRole("note")).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});

test("ProjectSearch filters sheets, switches active node on click, and clears on Escape", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto("/tests/ui/notes-info-search.html");

  await expect(page.getByTestId("active-node")).toHaveText("Plate Protocol");
  await expect(page.getByTestId("outline-idle")).toBeVisible();

  const searchInput = page.getByLabel("Search project");
  await searchInput.fill("Dose Groups");
  await expect(page.getByTestId("outline-idle")).toBeHidden();

  await page.getByRole("button", { name: /Dose Groups/ }).first().click();
  await expect(page.getByTestId("active-node")).toHaveText("Dose Groups");
  await expect(page.getByTestId("table-placeholder")).toBeVisible();

  await searchInput.focus();
  await page.keyboard.press("Escape");
  await expect(searchInput).toHaveValue("");
  await expect(page.getByTestId("outline-idle")).toBeVisible();

  // Track 22: search finds Info Sheet constant values and filters with #i.
  await searchInput.fill("PBS");
  await expect(page.getByRole("button", { name: /Constant \(Buffer\)/ })).toBeVisible();
  await searchInput.fill("#i");
  await expect(page.getByRole("button", { name: /Plate Protocol/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Dose Groups/ })).toHaveCount(0);
  await searchInput.focus();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("outline-idle")).toBeVisible();
  expect(pageErrors).toEqual([]);
});
