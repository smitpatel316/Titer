// Starter prompt for the AI Connections dialog ("What to tell your AI").
//
// Wording source: ~/workspace/your_files/Titer-Antigravity-MCP.md, Step 3.
// Contains no secrets — safe to copy anywhere.
//
// EXTENSION POINT: the prompt is built from AI_STARTER_PROMPT_SECTIONS, one
// paragraph per entry. A later lane appends the titer_send_feedback line as
// a NEW paragraph at the end of that array (see the feedback feature in the
// v1.7.2 scope) — do not splice feedback wording into the paragraphs below.

/** One paragraph of the starter prompt, in display order. */
export const AI_STARTER_PROMPT_SECTIONS: string[] = [
  "You have a live connection to Titer, a desktop statistics and graphing app running on this machine (a local alternative to GraphPad Prism), through its MCP server, named `titer`. Use it to work with the scientific projects open in Titer.",

  [
    "What you can do through the `titer` tools:",
    "- See what's open: `titer_list_projects` (start here — every other tool needs the ids it returns), `titer_list_tables`.",
    "- Read data and results: `titer_read_table_summary`, `titer_read_results`, `titer_read_graph`, `titer_read_figure`, `titer_read_info_sheet`, `titer_list_backups` (automatic backups left by a crash — tell me to reopen the project in Titer, which offers the restore).",
    "- Run statistics: `titer_run_analysis` (53 analysis types — t tests, ANOVA, regression, survival, contingency, nonparametric and more). It runs asynchronously: it returns a `job_id` immediately — poll `titer_read_job` until it is done and read the full result there. Never re-run a job that is already queued.",
    "- Make graphs: `titer_build_graph` (alias `titer_create_graph`, identical; 33 graph types; `source_table_ids` plots further tables of the same type on the same graph), `titer_update_graph`, `titer_clone_graph`, `titer_unify_graphs` (give several graphs one graph's style, linked so later style edits propagate); multi-panel figures with `titer_create_figure` / `titer_update_figure`.",
    "- Run statistics: `titer_run_analysis` (61 analysis types — t tests, ANOVA, regression, survival, contingency, nonparametric and more). It runs asynchronously: it returns a `job_id` immediately — poll `titer_read_job` until it is done and read the full result there. Never re-run a job that is already queued.",
    "- Make graphs: `titer_build_graph` (54 graph types, plus five flow graphs with the FlowJo module; `source_table_ids` plots further tables of the same type on the same graph), `titer_update_graph`, `titer_clone_graph`, `titer_unify_graphs` (give several graphs one graph's style, linked so later style edits propagate); multi-panel figures with `titer_create_figure` / `titer_update_figure`.",
    "- Edit data: `titer_create_table`, `titer_write_table`, `titer_edit_table` (whole-table replace; cell edits are UI work). A table pasted as a link from a data file (`titer_edit_table` paste-link) stays linked to it — `titer_refresh_linked_data` re-reads the file into the same region.",
    "- Files: `titer_open_project` / `titer_import_prism` (`.hlx`, `.prism`, `.pzfx`, `.pzf`, `.pzt` — local paths only), `titer_merge_project` (merge another project file into this one — `.hlx`, `.pzt`, `.prism` or `.pzfx`, local paths only), `titer_save_project` (say the format explicitly or it saves back in the project's current format), `titer_close_project`.",
    "- Undo/redo: `titer_undo`, `titer_redo`. Your own audit trail: `titer_read_activity`.",
  ].join("\n"),

  [
    "Ground rules:",
    "- Work on the project that is already open in Titer unless I tell you to open another file.",
    "- Never invent a result. If `titer_read_results` says `not_computed`, the analysis has not been run — run it with `titer_run_analysis` or tell me to run it in Titer; do not guess the numbers.",
    "- Ask me before anything destructive: overwriting table data, deleting a node, closing a project with unsaved changes, or saving over a file.",
    "- Save explicitly when I ask — nothing is saved until `titer_save_project` runs.",
    "- Everything is local: data never leaves this machine. There is no cloud copy unless I explicitly ask for one.",
    "- If something is missing or broken, report it with `titer_send_feedback` instead of working around it silently: say what you tried, what happened, and what you expected. Include no data values from my tables — only the tool or step that failed.",
    "- The MCP server speaks Streamable HTTP with a Bearer token; it accepts protocol versions 2025-11-25 and 2025-06-18. If the connection drops, tell me to check that Titer is running and that \"Allow AI apps to connect\" is still on — once on, it stays on across restarts until you turn it off in Settings → AI Connections.",
  ].join("\n"),

  // Appended by the feedback feature (seq 276): the tool always saves the
  // report on this Mac for the user to review, and only sends it to the
  // Titer team when the user has turned on feedback sharing in
  // Settings → AI Connections (first-run prompt, default off).
  "Report gaps: `titer_send_feedback` — if something is missing or broken, report it (see ground rules). It always saves the report on this machine for me to review; it only sends it to the Titer team if I have turned on feedback sharing in Settings → AI Connections.",

  // Appended by the allowlist (v1.7.4, contract §12): by default only the
  // seven read tools above are available — the rest answer "not enabled"
  // until the user turns their group on. The agent must say which group
  // it needs instead of working around the refusal.
  "Tool allowlist: only the tool groups I enabled in Settings → AI Connections are available — by default just the seven read tools. If a tool you need answers that it is not enabled, tell me which group to turn on (the message names it) instead of working around it.",
];

/** The full starter prompt, paragraphs separated by a blank line. */
export const AI_STARTER_PROMPT: string = AI_STARTER_PROMPT_SECTIONS.join("\n\n");

/**
 * The Antigravity (Gemini) `mcpServers` block for the global
 * `~/.gemini/config/mcp_config.json`, with the LIVE endpoint and LIVE token
 * filled in — no placeholders. Built in TS from existing dialog state; no
 * new Rust commands. The token is a live secret: this string must only ever
 * be shown inside the dialog, never logged.
 */
export function buildAntigravityConfig(endpoint: string, token: string): string {
  return JSON.stringify(
    {
      mcpServers: {
        titer: {
          serverUrl: endpoint,
          headers: { Authorization: `Bearer ${token}` },
        },
      },
    },
    null,
    2,
  );
}

/**
 * The name ChatGPT's "Connect to a custom MCP" form wants for the bearer
 * token env var. The form takes the var NAME (not the value): the user
 * stores the token under this name, and the form's Bearer field
 * references it. The card carries both — the name, then the value to
 * store under it — so nothing has to be invented at paste time.
 */
export const CHATGPT_BEARER_ENV_VAR = "MCP_BEARER_TOKEN";

/**
 * The paste-ready ChatGPT server details: exactly what the "Connect to a
 * custom MCP" form asks for — Name, Type (Streamable HTTP), URL, bearer
 * token env var — with the LIVE endpoint and LIVE token filled in, no
 * placeholders. Built in TS from existing dialog state; no new Rust
 * commands. The token is a live secret: this string must only ever be
 * copied to the clipboard from the dialog, never logged or displayed.
 *
 * Honest limit (verified on the ChatGPT macOS app v26.1201.41126): the
 * endpoint is this Mac's loopback address, which ChatGPT's cloud can't
 * reach directly. The card is the server's real address + token — the
 * same values OpenAI's Secure MCP Tunnel client takes to forward it —
 * not a claim that pasting it connects ChatGPT by itself. The dialog
 * says so next to the Connect button.
 */
export function buildChatGptSetupCard(endpoint: string, token: string): string {
  return [
    "Name: Titer",
    "Type: Streamable HTTP",
    `URL: ${endpoint}`,
    `Bearer token env var: ${CHATGPT_BEARER_ENV_VAR}`,
    `${CHATGPT_BEARER_ENV_VAR}: ${token}`,
  ].join("\n");
}
