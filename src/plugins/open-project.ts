// The host open-project identity, readable outside React (seq 756,
// CodeRabbit #132). Plugin sessions are bound to the app's open
// project at launch so the IPC guard can deny calls naming a foreign
// project — but the launch sites live in the marketplace store, which
// is not a React component and cannot call the project-store hook.
// The ProjectProvider (the one always-mounted owner of project state)
// registers a getter here; the marketplace wiring passes
// `currentOpenProjectId` into the store as its project-identity
// source, so every production launch site binds the session.
//
// Identity semantics mirror the plugin host router exactly
// (src/plugins/plugin-host-view.tsx): the open project's file path,
// or "untitled" when no file is open yet — the frontend has no
// project UUID, and the path is the identity the host itself echoes
// as `project_id`. The provider is registered by the provider
// component with cleanup on unmount; with no provider (tests, legacy
// contexts) reads return undefined and launches stay unbound, which
// is the pre-756 behaviour the guard documents for those contexts.

let provider: (() => string | undefined) | undefined;

/** Register (or clear, with `undefined`) the open-project identity
 *  provider. Called by the ProjectProvider on mount/unmount. */
export function setOpenProjectIdProvider(fn: (() => string | undefined) | undefined): void {
  provider = fn;
}

/** The host's open-project identity right now: the provider's value
 *  EXACTLY as supplied (trimming only tests for blank, CR #132 — a
 *  granted command supplies the actual path and the scope comparison
 *  is exact, so trimming here would change the project's identity),
 *  or `undefined` when there is no provider, the provider throws, or
 *  the value is blank — binding is best-effort identity, never a
 *  launch blocker. */
export function currentOpenProjectId(): string | undefined {
  if (provider === undefined) return undefined;
  try {
    const value = provider();
    if (typeof value !== "string") return undefined;
    return value.trim().length > 0 ? value : undefined;
  } catch {
    return undefined;
  }
}
