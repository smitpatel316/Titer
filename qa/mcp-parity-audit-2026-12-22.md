# MCP capability-vs-tool audit (seq 964, 2026-12-22)

Method: registered `titer_*` tools (Rust router + allowlist groups in
`src-tauri/src/mcp/settings.rs`) diffed against the app surfaces —
store actions (`src/store/`), Preferences dialog
(`src/lib/preferences.ts`), update channel (`src/lib/channel.ts`),
AI-provider/plugin/extension surfaces. Sequenced after Prism per
Smit Dec 21; table-folder tools (954) and sheet-metadata/activate/
move-tab landed in 2.15.14/2.15.15.

## Inventory at audit open

120 tools (31 read-only / 89 mutating), 13 allowlist groups, default
= read group only. Coverage gate: `tests/mcp-coverage-180.ts`.

## Gaps found

| Surface | State at open | This batch |
| --- | --- | --- |
| Preferences (11 scalar keys: zoom reset, note/default font, measurement unit, title autocomplete, graph alerts, auto-update check, P-value format/digits, auto-create info, extended log) | no tool | **closed for those 11 keys**: `titer_get_preferences` + `titer_set_preference` (validated keys/values, same loaders/savers as the dialog). Preferences as a whole is NOT closed — see the remainder row |
| Preferences remainder (autosave, theme, decimalSeparator, categoryAutocomplete, FlowJo module toggle, feedback sharing, print settings) | no tool | open — dialog-only for now; not covered by the 11-key closure above (sweep161 narrowed this claim) |
| Update status | no tool | **closed (read-only)**: `titer_update_status` — running vs channel latest + quiet/optional/forced/disabled (unknown, no verdict, when only a stale cached manifest answers — sweep161); installing stays the user's Update Now click |
| Telemetry consent | no tool | **deliberately not exposed** — consent is the user's, never an agent's to flip |
| Object preferences (new-graph defaults, default folders, clipboard options) | no tool | open — needs a typed object schema per setting; dialog-only for now |
| AI provider (provider/model/API-key config, AI chat) | no tool | open — key material must never transit MCP; a read-only provider/model listing is the safe first step |
| Plugins (list/run analyses) | `titer_list_plugin_analyses` + `titer_run_plugin_analysis` | covered for analyses; install/enable/disable/signing stays dialog-only (trust decision) |
| Extensions (LabForge companion, seq 753) | pairing/qualification in dialog | open, deferred behind 753 trigger gates |
| MCP server safety settings (enable/token) | app commands, not tools | **deliberately not exposed** (roadmap §3) |

## After this batch

123 tools (33 read-only / 90 mutating), 14 allowlist groups (new
`settings` group, off by default like every non-read group). Count
pins updated everywhere they are asserted: `mcp.rs` header +
instructions, README, AI Connections dialog, coverage gate,
readonly-split pin, Rust inventory asserts.

Remaining 964 work, in order: the Preferences remainder above
(autosave / theme / decimalSeparator / categoryAutocomplete /
FlowJo toggle / feedback sharing / print settings — each needs its
own validated key or a deliberate dialog-only call),
object-preference schemas, read-only AI-provider listing, extension
surface when 753 unblocks. Each lands
with registry + dispatch + allowlist + coverage row + count pins, or
it is not done.

## Remainder completion (Dec 22, after 2.16.0/114)

130 tools (36 read-only / 94 mutating), 14 allowlist groups, 93
default-on (destructive/export/cloud/project/feedback/flow opt-in).
Recount is scripted in `tests/plane37/mcp-store-action-diff.ts`:
100 dispatch cases (78 operation-classified, 20 read-only, 2
app-level) + 31 Rust-native tools (99 dispatched tools + noop), 91
store actions (76 covered, 14 internal/UI, 1 named gap).

| Surface | State |
| --- | --- |
| Preferences remainder (autosave, theme, decimalSeparator, categoryAutocomplete, FlowJo toggle) | **closed**: validated scalar keys in `titer_get/set_preference` |
| Print settings + object preferences (new-graph defaults, default folders, clipboard options) | **closed**: typed partial-object schemas in `titer_set_preference`; unknown fields / out-of-range values refuse by name, nothing saved on refusal |
| Feedback sharing | **closed with the safety split**: read in `titer_get_preferences`, set only via `titer_set_feedback_sharing` in the opt-in feedback group — the default-on settings group cannot flip a sharing consent |
| AI provider/model listing | **closed read-only**: `titer_list_ai_providers` — metadata only (provider, models, selected model, hosted consent); API key, fingerprint and custom endpoint never exposed, OS keychain never read; config stays dialog-only |
| Templates | **closed**: `titer_list_templates` (built-ins + folders + shared .pzt), `titer_manage_template_folders`, `titer_save_as_template` (template/example/method, export group). Apply was already covered (create_project template, open_project, apply_method) |
| Gallery | **closed**: `titer_list_gallery` + `titer_duplicate_gallery_graphs` (batch, one undo step). Batch rename/highlight/resize/recolor/export/send compose from per-node tools; batch print stays File ▸ Print with agent-settable print settings |
| Backup restore | **deliberately user-only**: `titer_list_backups` lists, the crash-recovery dialog restores — restoring overwrites the live project and asks about unsaved work, so no agent tool |
| Saved-script CRUD + run-on-open hooks (`setScripts`) | **closed** (lane E, after 2.17.0): `titer_list_saved_scripts` (read group, text + hooks), `titer_save_saved_script` + `titer_delete_saved_script` (destructive group, opt-in, confirm-first like `titer_run_script`, never offered to the in-app chat — a hooked script is deferred code execution). Save mirrors the dialog: by `script_id`, or by name (existing name updates in place); a rename onto another script's name refuses. One undo step; reaches the file on project save |
| Telemetry consent, MCP safety settings, plugin install/enable/signing | **by design, not exposed** (unchanged) |
| Extensions (LabForge companion, seq 753) | deferred behind 753 trigger gates (unchanged) |

## setScripts closure (lane E, after 2.17.0)

133 tools (37 read-only / 96 mutating), 14 allowlist groups, 94
default-on (only the read-only list tool joins the default set;
save/delete are destructive-group opt-in). 103 dispatch cases
(80 operation-classified, 21 read-only, 2 app-level) + 31
Rust-native tools; 91 store actions (77 covered, 14 internal/UI,
0 gaps). The recount pin now asserts zero named gaps.
