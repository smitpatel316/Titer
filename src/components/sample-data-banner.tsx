// Sample-data honesty banner for workbench tools (sweep 176 C3).
//
// Several calculators seed their inputs with a worked example so the
// panel shows something on first open. That example must never read
// as the user's own result: while the seeded text is untouched this
// banner says so, and the host disables create-table/export actions
// until the data is edited.
export function SampleDataBanner({ testId }: { testId: string }) {
  return (
    <p
      role="note"
      data-testid={testId}
      className="rounded-md border border-separator bg-control/60 p-2 text-small text-secondary"
    >
      Sample data — the values below are a worked example, not your measurements. Replace them
      with your own data; creating a table from the sample is disabled until you edit it.
    </p>
  );
}

/** Shared styling for the paste-your-data textareas in workbench tools. */
export const workbenchTextareaCls =
  "w-full rounded-md border border-separator bg-control p-2 font-mono text-small text-primary outline-none focus:ring-2 focus:ring-accent";
