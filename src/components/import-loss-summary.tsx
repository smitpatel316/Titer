// Plane 31: the in-app import summary panel — the transferred /
// regenerated / dropped buckets (plus warnings) the converter CLI has
// written to `import-loss-report.json` since seq 945, rendered in the
// Convert dialog's done panel. Purely presentational: the buckets come
// from `src/lib/import-loss-summary.ts`, the same builders the CLI uses.
import { formatImportSummaryHeadline, type LossBuckets } from "../lib/import-loss-summary";

function BucketList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h3 className="text-regular font-semibold">
        {title} ({items.length})
      </h3>
      <ul className="list-disc ps-5 text-regular text-secondary">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

export function ImportLossSummaryPanel({ summary }: { summary: LossBuckets }) {
  return (
    <section aria-label="Import summary" className="flex flex-col gap-2">
      <p className="text-regular font-semibold">{formatImportSummaryHeadline(summary)}</p>
      <BucketList title="Transferred" items={summary.transferred} />
      <BucketList title="Regenerated" items={summary.regenerated} />
      <BucketList title="Dropped" items={summary.dropped} />
      {summary.warnings.length > 0 && (
        <div>
          <h3 className="text-regular font-semibold">Warnings ({summary.warnings.length})</h3>
          <ul className="list-disc ps-5 text-regular text-secondary">
            {summary.warnings.map((issue, i) => (
              <li key={i}>{issue.severity === "error" ? "Error" : "Warning"}: {issue.message}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
