// Lane F remainder (docs/headless-e2e.md "Still open"): MCP tools/list
// surface in Playwright. The Rust half (tools/list advertises only the
// allowlisted tools, call_tool rejects the rest) is cargo-pinned; what
// had no browser E2E is the renderer half of that contract — Settings →
// AI Connections → Permissions lists exactly the allowlist groups that
// determine the advertised set, with the real default-on count, and a
// toggle round-trips the exact group ids the server then applies (and
// broadcasts as notifications/tools/list_changed).
//
// The groups fed to the dialog are parsed from the real registry
// (src-tauri/src/mcp/settings.rs ALLOWLIST_GROUPS +
// ALLOWLIST_DEFAULT_GROUPS) in the test process, not hand-copied: if a
// tool/group/default changes in Rust, this spec's expectations move
// with it, and the pinned totals (140 tools, 97 default-on) fail until
// the dialog copy and this pin are updated together.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./fixtures";

interface AllowlistGroup {
  id: string;
  label: string;
  description: string;
  tools: string[];
  enabled: boolean;
}

function parseRegistry(): { groups: AllowlistGroup[]; defaults: string[] } {
  const source = readFileSync("src-tauri/src/mcp/settings.rs", "utf8");

  const defaultsBlock = /ALLOWLIST_DEFAULT_GROUPS[^=]*=\s*&\[([^\]]*)\]/.exec(source);
  if (!defaultsBlock) throw new Error("ALLOWLIST_DEFAULT_GROUPS not found in settings.rs");
  const defaults = [...defaultsBlock[1].matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);

  const groupsStart = source.indexOf("ALLOWLIST_GROUPS");
  if (groupsStart < 0) throw new Error("ALLOWLIST_GROUPS not found in settings.rs");
  const groupsSource = source.slice(groupsStart);
  const groups: AllowlistGroup[] = [];
  const groupRe =
    /AllowlistGroup\s*\{\s*id:\s*"([^"]+)",\s*label:\s*"([^"]+)",\s*description:\s*"((?:[^"\\]|\\.)*)",\s*tools:\s*&\[([^\]]*)\]/g;
  for (const match of groupsSource.matchAll(groupRe)) {
    const tools = [...match[4].matchAll(/"(titer_[a-z_]+)"/g)].map((m) => m[1]);
    groups.push({
      id: match[1],
      label: match[2],
      description: match[3].replace(/\\"/g, '"'),
      tools,
      enabled: defaults.includes(match[1]),
    });
  }
  if (groups.length === 0) throw new Error("no allowlist groups parsed from settings.rs");
  return { groups, defaults };
}

async function openPermissions(page: Page, groups: AllowlistGroup[]) {
  await page.addInitScript((seeded) => {
    let allowlist = seeded;
    const setCalls: string[][] = [];
    (window as unknown as { __MCP_SET_CALLS__: string[][] }).__MCP_SET_CALLS__ = setCalls;
    let nextCallbackId = 1;
    Object.defineProperty(window, "__TAURI_INTERNALS__", {
      value: {
        invoke: async (command: string, args?: { groups?: string[] }) => {
          switch (command) {
            case "mcp_status":
              return { enabled: true, running: true, port: 0, endpoint: "http://127.0.0.1:0/mcp", has_token: true };
            case "mcp_allowlist":
              return allowlist;
            case "mcp_set_allowlist": {
              const enabled = args?.groups ?? [];
              setCalls.push([...enabled]);
              allowlist = allowlist.map((g) => ({ ...g, enabled: enabled.includes(g.id) }));
              return allowlist;
            }
            case "ai_chat_tools_settings":
              return { groups: [], default_tools: [] };
            case "mcp_activity":
            case "mcp_feedback":
            case "mcp_error_log":
              return [];
            case "mcp_feedback_consent":
            case "mcp_error_log_consent":
              return null;
            default:
              return null;
          }
        },
        transformCallback: () => nextCallbackId++,
        unregisterCallback: () => {},
        metadata: {
          currentWindow: { label: "main" },
          currentWebview: { label: "main", windowLabel: "main" },
        },
      },
    });
  }, groups);
  await page.goto("/tests/ui/project-dialogs.html");
  await page.getByRole("button", { name: "Open AI Connections" }).click();
  const dialog = page.getByRole("dialog", { name: "AI Connections" });
  await expect(dialog).toBeVisible();
  await dialog.locator("summary", { hasText: "Permissions" }).click();
  return dialog;
}

async function setCalls(page: Page): Promise<string[][]> {
  return page.evaluate(
    () => (window as unknown as { __MCP_SET_CALLS__: string[][] }).__MCP_SET_CALLS__,
  );
}

test("MCP tools/list surface: Permissions lists the real registry, 97 of 140 on by default", async ({ page }) => {
  const { groups, defaults } = parseRegistry();
  const allTools = groups.flatMap((g) => g.tools);
  // Registry invariants the advertised tools/list relies on: every tool
  // in exactly one group, pinned totals matching the dialog copy.
  expect(new Set(allTools).size).toBe(allTools.length);
  expect(allTools.length).toBe(140);
  const defaultOn = groups.filter((g) => defaults.includes(g.id)).flatMap((g) => g.tools);
  expect(defaultOn.length).toBe(97);
  for (const optIn of ["destructive", "export", "cloud", "project", "feedback", "flow"]) {
    expect(defaults).not.toContain(optIn);
  }

  const dialog = await openPermissions(page, groups);
  await expect(dialog.locator("summary", { hasText: "Permissions" })).toContainText("97 tools enabled");
  await expect(dialog.getByText(/Most groups are on by default \(97 tools\)/)).toBeVisible();

  for (const group of groups) {
    const toggle = dialog.getByRole("switch", { name: group.label, exact: true });
    await expect(toggle).toBeVisible();
    if (group.enabled) await expect(toggle).toBeChecked();
    else await expect(toggle).not.toBeChecked();
  }
});

test("MCP tools/list surface: toggling Export round-trips the exact group set the server applies", async ({ page }) => {
  const { groups, defaults } = parseRegistry();
  const exportGroup = groups.find((g) => g.id === "export")!;
  const dialog = await openPermissions(page, groups);

  await dialog.getByRole("switch", { name: exportGroup.label, exact: true }).click();
  const expectedCount = 97 + exportGroup.tools.length;
  await expect(dialog.locator("summary", { hasText: "Permissions" })).toContainText(
    `${expectedCount} tools enabled`,
  );
  let calls = await setCalls(page);
  expect(calls).toHaveLength(1);
  expect([...calls[0]].sort()).toEqual([...defaults, "export"].sort());

  // Toggling a default-on group off removes exactly that group.
  const readGroup = groups.find((g) => g.id === "read")!;
  await dialog.getByRole("switch", { name: readGroup.label, exact: true }).click();
  await expect(dialog.locator("summary", { hasText: "Permissions" })).toContainText(
    `${expectedCount - readGroup.tools.length} tools enabled`,
  );
  calls = await setCalls(page);
  expect(calls).toHaveLength(2);
  expect([...calls[1]].sort()).toEqual([...defaults.filter((id) => id !== "read"), "export"].sort());
});
