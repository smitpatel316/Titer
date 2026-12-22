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
