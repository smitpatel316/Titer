// Forms/settings a11y fixture: mounts the real Preferences dialog, the
// real AnalysisWizard and the real AI Connections dialog in one page so
// the keyboard/semantics pin can drive all three surfaces. The Tauri
// mock MUST be the first import (see tauri-internals-mock.ts): AI
// Connections only renders its native surface when `isNative` is true,
// so the handler below stubs the mcp_* commands it calls.
import "./tauri-internals-mock";
import { setTauriInvokeHandler } from "./tauri-internals-mock";
import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { AiConnectionsDialog } from "../../src/components/ai-connections-dialog";
import { PreferencesDialog } from "../../src/components/preferences-dialog";
import { AnalysisWizard } from "../../src/views/analyses/analysis-wizard";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import "../../src/styles.css";

let mcpEnabled = true;
let allowlist = [
  {
    id: "default",
    label: "Default (read project data)",
    description: "Read tables, results and project structure. 7 tools.",
    tools: ["titer_list_tables", "titer_read_results"],
    enabled: true,
  },
  {
    id: "writes",
    label: "Write and run",
    description: "Change data, run analyses and scripts. 12 tools.",
    tools: ["titer_write_table"],
    enabled: false,
  },
];
let chatTools = {
  groups: [
    {
      id: "writes",
      label: "Write and run (chat)",
      description: "Change data and run analyses from the chat.",
      tools: ["titer_write_table"],
      enabled: false,
    },
  ],
  default_tools: ["titer_list_tables"],
};

const status = () => ({
  enabled: mcpEnabled,
  running: false,
  port: null,
  endpoint: null,
  has_token: true,
});

setTauriInvokeHandler((command, args) => {
  const record = (args ?? {}) as { groups?: string[]; enabled?: boolean; sharing?: boolean };
  switch (command) {
    case "mcp_status":
      return status();
    case "mcp_set_enabled":
      mcpEnabled = record.enabled ?? mcpEnabled;
      return status();
    case "mcp_allowlist":
      return allowlist;
    case "mcp_set_allowlist":
      allowlist = allowlist.map((g) => ({ ...g, enabled: (record.groups ?? []).includes(g.id) }));
      return allowlist;
    case "ai_chat_tools_settings":
      return chatTools;
    case "ai_chat_tools_set_groups":
      chatTools = {
        ...chatTools,
        groups: chatTools.groups.map((g) => ({ ...g, enabled: (record.groups ?? []).includes(g.id) })),
      };
      return chatTools;
    case "mcp_activity":
      return [];
    case "mcp_feedback":
      return [];
    case "mcp_feedback_consent":
      return null;
    case "mcp_set_feedback_consent":
      return record.sharing ?? null;
    case "mcp_error_log":
      return [];
    case "mcp_error_log_consent":
      return null;
    case "mcp_set_error_log_consent":
      return record.sharing ?? null;
    case "mcp_flush_error_log":
      return { sharing: "disabled", sent: 0, failed: 0 };
    case "mcp_token":
      return "test-token";
    case "mcp_regenerate_token":
      return "test-token-2";
    case "mcp_claude_code_command":
      return "claude mcp add titer";
    default:
      return undefined;
  }
});

function FormsSettingsHarness() {
  const { loadProject, openSelector, selector } = useProjectStore();

  useEffect(() => {
    loadProject({
      nodes: {
        t1: {
          id: "t1",
          type: "table",
          name: "Dose Groups",
          tableType: "column",
          parentId: null,
          data: {
            columns: ["Title", "Ctrl", "Treated"],
            rows: [
              ["R1", "10", "14"],
              ["R2", "11", "15"],
              ["R3", "12", "16"],
              ["R4", "13", "17"],
            ],
          },
        },
      },
      rootOrder: ["t1"],
      childOrder: { t1: [] },
      activeNodeId: "t1",
      filePath: null,
    });
  }, [loadProject]);

  return (
    <div className="p-4 flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => openSelector({ kind: "preferences" })}>
          Open Preferences
        </button>
        <button type="button" onClick={() => openSelector({ kind: "ai-connections" })}>
          Open AI Connections
        </button>
        <button
          type="button"
          onClick={() => openSelector({ kind: "analysis-params", tableId: "t1", testType: "compare-two-groups" })}
        >
          Open Compare Two Groups
        </button>
        <button type="button" onClick={() => openSelector({ kind: "analysis-params", tableId: "t1", testType: "outliers" })}>
          Open Outliers
        </button>
      </div>
      <p data-testid="active-selector">{selector?.kind ?? "none"}</p>
      <PreferencesDialog />
      <AiConnectionsDialog />
      <AnalysisWizard />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    <FormsSettingsHarness />
  </ProjectProvider>,
);
