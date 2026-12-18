# MCP mutations vs the operation context (M8 inventory)

Every `executeJob` action in `src/store/mcp-dispatch.ts` is classified
in code: `MCP_ACTION_OPERATIONS` (71 mutating actions, each mapped to
the closest operation capability) and `MCP_READONLY_ACTIONS` (13
actions). `executeJob` refuses a mutating action before dispatch when
the job's `OperationContext` lacks the mapped grant, was cancelled, or
the project changed since the context was bound
(`requireOperation` in `src/services/context.ts`).

Before this inventory, only create/run-analysis, plugin-analysis
creation, and table creation/import checked the context; every other
mutation (rename, delete, reorder, undo/redo, graph/figure/layout/
drawing writes, flow writes, document save/merge/close, method/
template/wand/batch/script, exports) bypassed it entirely.

## Principals

- **MCP**: the job context (`mcpJobContext`) grants every operation,
  so the guard binds project identity and cancellation, not grants.
- **Plugin**: the plugin host only ever dispatches `run-analysis`,
  `create-analysis`, and `import-data-file`, with grants matching
  their mapped operations (`run-analysis`, `write-analysis`,
  `create-table`). No other action is reachable from a plugin.
- **UI workflow**: does not go through `executeJob`; the production
  workflow host checks its own context per step.

## Read-only / exempt actions

`noop`, `list-plugin-analyses`, `check-table-compatibility`,
`list-flow-gates`, `list-regenerable-graphs`, `list-layouts`,
`list-tabs`, `draft-workflow` (pure validation), `sample-size-power`,
`recommend-tests` mutate nothing.

`open-tab`, `close-tab`, `activate-tab` change project identity by
design, so they cannot be bound to the context's project; they are
exempt and listed with the read-only set.

## Remaining post-await bypasses (documented, not fixed here)

The guard runs at dispatch. Actions whose write lands after an
`await` can still race a tab switch mid-job unless the executor
re-checks:

- Already re-checked inside the executor: `run-analysis`
  (freshness/cancellation/withdraw), `import-data-file` (receipt +
  exact-revision check), workflow steps (per-step context checks in
  the production host).
- Not re-checked after their await: `import-prism`, `import-fcs`,
  `merge-project`, `save-project`, `simulate-data`, `run-script`,
  `batch-run-analysis`, flow exports, and the graph/figure/office
  exports. Their writes route through the active tab's actions, so a
  tab switch during the await can land the result in the newly active
  project (exports only read, so the risk there is exporting the
  wrong project, not mutating it). Closing these needs the context
  threaded into `mcp-document.ts`, `mcp-flow.ts`, and
  `mcp-export.ts` executors with a post-await `requireOperation`
  before each write; that is a follow-up lane, tracked here so the
  bypass is explicit rather than silent.

Synchronous mutating actions have no await between the guard and the
write, so the dispatch-time check is exact for them.
