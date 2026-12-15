import { expect, test, type Page } from "./fixtures";

// Lane L6 pin (forms/settings): keyboard-only + screen-reader semantics for
// the Preferences dialog, the analysis wizard and Settings -> AI
// Connections. Every test drives the surface by keyboard and asserts the
// programmatic semantics a screen reader announces (accessible names,
// aria-pressed/checked, aria-invalid/describedby, radio-group arrow keys,
// focus return). On the unmodified base these FAIL at the barriers the
// test names; the fix makes them PASS without moving any visible control.

type ControlName = { tag: string; type: string | null; name: string; id: string };

async function controlNames(dialog: ReturnType<Page["locator"]>): Promise<ControlName[]> {
  return dialog.evaluate((root) => {
    const nameOf = (el: Element): string => {
      const labelledBy = el.getAttribute("aria-labelledby");
      if (labelledBy) {
        const text = labelledBy
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
          .join(" ")
          .trim();
        if (text) return text;
      }
      const ariaLabel = el.getAttribute("aria-label");
      if (ariaLabel?.trim()) return ariaLabel.trim();
      const htmlId = (el as HTMLInputElement).id;
      if (htmlId) {
        const label = document.querySelector(`label[for="${CSS.escape(htmlId)}"]`);
        if (label?.textContent?.trim()) return label.textContent.trim();
      }
      const wrap = el.closest("label");
      if (wrap) {
        const clone = wrap.cloneNode(true) as HTMLElement;
        clone.querySelectorAll("input, select, textarea, button").forEach((n) => n.remove());
        const text = clone.textContent?.trim().replace(/\s+/g, " ") ?? "";
        if (text) return text;
      }
      return "";
    };
    return [...root.querySelectorAll("input, select, textarea")].map((el) => ({
      tag: el.tagName.toLowerCase(),
      type: el.getAttribute("type"),
      name: nameOf(el),
      id: (el as HTMLInputElement).id,
    }));
  });
}

test("Preferences sweep: every control in every section has an accessible name and folder pickers are distinguishable", async ({
  page,
}: {
  page: Page;
}) => {
  await page.goto("/tests/ui/forms-settings.html");
  const preferences = page.getByRole("dialog", { name: "Preferences" });
  await page.getByRole("button", { name: "Open Preferences" }).click();
  await expect(preferences).toBeVisible();

  const sections = ["General", "Data entry", "Appearance", "Graphs", "File locations", "AI Connections", "FlowJo", "Feedback", "Print"];
  for (const section of sections) {
    await preferences.getByRole("button", { name: section, exact: true }).click();
    const controls = await controlNames(preferences);
    const unlabelled = controls.filter((c) => c.name === "");
    expect(unlabelled, `${section} unlabelled controls: ${JSON.stringify(unlabelled)}`).toEqual([]);
  }

  // The three folder rows each offer "Choose…": three buttons with the
  // identical name are indistinguishable to a screen-reader user tabbing
  // through File locations (Tab lands on "Choose…, button" three times).
  await preferences.getByRole("button", { name: "File locations" }).click();
  const bareChoose = preferences.getByRole("button", { name: "Choose…", exact: true });
  await expect(bareChoose).toHaveCount(0);
  await expect(preferences.getByRole("button", { name: /Choose projects folder/ })).toBeVisible();
  await expect(preferences.getByRole("button", { name: /Choose imports folder/ })).toBeVisible();
  await expect(preferences.getByRole("button", { name: /Choose exports folder/ })).toBeVisible();

  // 200%-zoom proxy: at a narrow viewport the dialog and its dismiss
  // button stay reachable (no clipping of essential controls).
  await page.setViewportSize({ width: 390, height: 700 });
  await preferences.getByRole("button", { name: "Print" }).click();
  await expect(preferences.getByRole("spinbutton", { name: "Scale (%)" })).toBeVisible();
  await expect(preferences.getByRole("button", { name: "Done" })).toBeInViewport();
});

test("Segmented choices expose their selected value to a screen reader (aria-pressed + named group)", async ({
  page,
}: {
  page: Page;
}) => {
  await page.goto("/tests/ui/forms-settings.html");
  const preferences = page.getByRole("dialog", { name: "Preferences" });
  await page.getByRole("button", { name: "Open Preferences" }).click();
  await preferences.getByRole("button", { name: "Print" }).click();

  const orientation = preferences.getByRole("group", { name: "Orientation" });
  await expect(orientation).toBeVisible();
  const portrait = orientation.getByRole("button", { name: "Portrait" });
  const landscape = orientation.getByRole("button", { name: "Landscape" });
  await expect(portrait).toHaveAttribute("aria-pressed", "true");
  await expect(landscape).toHaveAttribute("aria-pressed", "false");

  // Keyboard only: Tab order reaches Landscape, Space selects it, and the
  // pressed state follows so a screen reader announces the new value.
  await landscape.focus();
  await page.keyboard.press("Space");
  await expect(landscape).toHaveAttribute("aria-pressed", "true");
  await expect(portrait).toHaveAttribute("aria-pressed", "false");
});

test("Wizard radio group: named by its question, one Tab stop, ArrowDown moves and selects", async ({ page }: { page: Page }) => {
  await page.goto("/tests/ui/forms-settings.html");
  const opener = page.getByRole("button", { name: "Open Compare Two Groups" });
  await opener.focus();
  await page.keyboard.press("Enter");

  const dialog = page.getByRole("dialog", { name: "Compare Two Groups" });
  await expect(dialog).toBeVisible();

  // Screen-reader barrier on the base code: the radiogroup carries no
  // accessible name, so landing on a radio announces only the option.
  const group = dialog.getByRole("radiogroup");
  await expect(group).toHaveAttribute("aria-label", "How were the data collected?");

  const unpaired = dialog.getByRole("radio", { name: "Unpaired (independent groups)" });
  const paired = dialog.getByRole("radio", { name: "Paired (matched samples)" });
  await expect(unpaired).toBeChecked();
  await expect(unpaired).toBeFocused();

  // Barrier: radios have no shared `name`, so ArrowDown is a no-op and
  // every option is its own Tab stop. With a name, ArrowDown moves focus
  // AND selection (native radio behaviour), and one Tab leaves the group.
  await page.keyboard.press("ArrowDown");
  await expect(paired).toBeChecked();
  await expect(paired).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(paired).not.toBeFocused();
  const focusAfterTab = await page.evaluate(() => (document.activeElement as HTMLElement | null)?.tagName ?? "");
  expect(focusAfterTab).not.toBe("INPUT");

  // Esc closes and focus returns to the invoking button.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
});

test("Wizard validation error is associated with its field (aria-invalid + describedby + announced)", async ({
  page,
}: {
  page: Page;
}) => {
  await page.goto("/tests/ui/forms-settings.html");
  await page.getByRole("button", { name: "Open Outliers" }).click();
  const dialog = page.getByRole("dialog", { name: /Outlier/ });
  await expect(dialog).toBeVisible();

  // Step 1: data sets (both ticked) -> Next. Step 2: ROUT (default) -> Next.
  await dialog.getByRole("button", { name: "Next" }).click();
  await dialog.getByRole("radio", { name: /ROUT method/ }).check();
  await dialog.getByRole("button", { name: "Next" }).click();

  const qInput = dialog.getByRole("spinbutton", { name: "Q (%) =" });
  await expect(qInput).toBeFocused();

  // Type an out-of-range Q by keyboard: 0 fails routQError ("Q must be
  // between 0.01 and 50.") and blocks Next. A screen-reader user must get
  // the error from the field itself, announced, not only from the dialog
  // description text they may never revisit while focused in the field.
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("0");
  await expect(dialog.getByText("Q must be between 0.01 and 50.")).toBeVisible();

  await expect(qInput).toHaveAttribute("aria-invalid", "true");
  const describedBy = await qInput.getAttribute("aria-describedby");
  expect(describedBy, "spinbutton aria-describedby").toBeTruthy();
  const errorElement = page.locator(`#${describedBy}`);
  await expect(errorElement).toContainText("Q must be between 0.01 and 50.");
  await expect(errorElement).toHaveAttribute("role", "alert");
  await expect(dialog.getByRole("button", { name: "Run" })).toBeDisabled();
});

test("AI Connections toggles: switch semantics, Space toggles, labelled by tool group name and description", async ({
  page,
}: {
  page: Page;
}) => {
  await page.goto("/tests/ui/forms-settings.html");
  await page.getByRole("button", { name: "Open AI Connections" }).click();
  const dialog = page.getByRole("dialog", { name: "AI Connections" });
  await expect(dialog).toBeVisible();

  const master = dialog.getByRole("switch", { name: "Allow AI apps to connect" });
  await expect(master).toBeChecked();
  await expect(dialog.getByRole("status")).toContainText("Server enabled but unavailable");
  await master.focus();
  await page.keyboard.press("Space");
  await expect(master).not.toBeChecked();
  await expect(dialog.getByRole("status")).toContainText("Server off");
  await page.keyboard.press("Space");
  await expect(master).toBeChecked();

  // Allowlist: open Permissions, then the "Write and run" switch must be
  // named by the group label AND described by the group description, so
  // a screen-reader user hears what granting it allows before toggling.
  await dialog.locator("summary", { hasText: "Permissions" }).click();
  const writeSwitch = dialog.getByRole("switch", { name: "Write and run" });
  await expect(writeSwitch).toBeVisible();
  await expect(writeSwitch).not.toBeChecked();
  const describedBy = await writeSwitch.getAttribute("aria-describedby");
  expect(describedBy, "allowlist switch aria-describedby").toBeTruthy();
  await expect(page.locator(`#${describedBy}`)).toContainText("Change data, run analyses and scripts.");

  await writeSwitch.focus();
  await page.keyboard.press("Space");
  await expect(writeSwitch).toBeChecked();
  await expect(dialog.locator("summary", { hasText: "Permissions" })).toContainText("3 tools enabled");
});

// FINDING (pinned, not fixed in this lane): the explanatory <p> under a
// Preferences checkbox (Autosave, Graph alerts, …) is readable in browse
// order but is not programmatically associated with the checkbox, so a
// screen-reader user focused on the checkbox hears its name and state
// without the description. Fixing it means id+aria-describedby wiring at
// ~8 sites in preferences-dialog.tsx; the switches in the same dialog
// (FlowJo, Feedback) and every AI Connections ToggleRow got the wiring
// in this lane, these checkbox rows did not. Un-fixme when wired.
test.fixme("FINDING: Preferences checkbox descriptions are associated via aria-describedby", async ({ page }: { page: Page }) => {
  await page.goto("/tests/ui/forms-settings.html");
  const preferences = page.getByRole("dialog", { name: "Preferences" });
  await page.getByRole("button", { name: "Open Preferences" }).click();
  const autosave = preferences.getByRole("checkbox", { name: "Autosave" });
  const describedBy = await autosave.getAttribute("aria-describedby");
  expect(describedBy).toBeTruthy();
  await expect(page.locator(`#${describedBy}`)).toContainText("seconds after you stop editing");
});
