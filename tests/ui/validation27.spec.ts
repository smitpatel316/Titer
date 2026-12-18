import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";

// Seq 943: the in-app About/Help link to the public validation page
// navigates through the fixed-address openLink on the mocked bridge.
// The click assert alone would pass on a tree where the "validation"
// key does not exist (types are erased at runtime), so the wiring
// asserts below read the real sources: the TS key, both Rust
// open_link arms, the Help menu entry and the About credits (menus.ts
// text + the macOS RTF hyperlink) must all name the same page.

test("Validation Results opens the validation page on the mocked bridge", async ({ page }) => {
  await page.goto("/tests/ui/validation27.html");
  await expect(page.getByRole("heading", { name: "About Titer" })).toBeVisible();
  await expect(page.getByText("https://titer.smitpatel.net/validation.html")).toBeVisible();

  await page.getByRole("button", { name: "Validation Results" }).click();
  await expect(page.getByRole("status")).toContainText("Opened validation results");

  const calls = await page.evaluate(
    () =>
      (
        window as unknown as {
          __TITER_E2E__: {
            callsFor: (command: string) => { command: string; args: unknown }[];
            unhandled: string[];
          };
        }
      ).__TITER_E2E__.callsFor("open_link"),
  );
  expect(calls, "exactly one open_link call for the validation page").toEqual([
    { command: "open_link", args: { link: "validation" } },
  ]);
  const unhandled = await page.evaluate(
    () => (window as unknown as { __TITER_E2E__: { unhandled: string[] } }).__TITER_E2E__.unhandled,
  );
  expect(unhandled, "no unhandled bridge calls").toEqual([]);
});

test("the validation destination is wired in the shell sources", async () => {
  const url = "https://titer.smitpatel.net/validation.html";
  const menus = readFileSync("src/menus.ts", "utf8");
  const native = readFileSync("src/native.ts", "utf8");
  const platform = readFileSync("src-tauri/src/platform.rs", "utf8");
  const credits = readFileSync("src-tauri/Credits.rtf", "utf8");
  expect(menus).toContain(`const VALIDATION_URL = "${url}"`);
  expect(menus).toContain("Validation Results: ${VALIDATION_URL}");
  expect(menus).toContain('{ text: "Validation Results", action: () => openLink("validation") }');
  expect(native).toContain('| "validation"');
  expect(platform).toContain(`"validation" => c"${url}"`);
  expect(platform).toContain(`"validation" => "${url}"`);
  expect(credits).toContain(`HYPERLINK "${url}"`);
});
