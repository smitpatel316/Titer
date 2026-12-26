// Filterable Prism 11.2 / NIST / R validation parity table (Roadmap S2-6).
// Sweep 175 E10: not yet wired into the app/site — fixture-tested only.
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import {
  filterParityCatalog,
  summarizeParityCatalog,
  VALIDATION_PARITY_CATALOG,
  type ParityOracle,
  type ParityStatus,
  type ValidationParityEntry,
} from "../lib/validation-parity";

const ORACLES: readonly (ParityOracle | "all")[] = ["all", "Prism 11.2", "R / CRAN", "NIST StRD", "Analytic (closed-form)"];

const STATUS_BADGE: Record<ParityStatus, string> = {
  "exact-match": "bg-support-green/20 text-primary",
  "tolerance-match": "bg-accent/20 text-primary",
  "documented-divergence": "bg-control text-secondary",
};

export interface ValidationParityTableProps {
  entries?: readonly ValidationParityEntry[];
}

export function ValidationParityTable({
  entries = VALIDATION_PARITY_CATALOG,
}: ValidationParityTableProps) {
  const [oracle, setOracle] = useState<ParityOracle | "all">("all");
  const [query, setQuery] = useState("");

  const filtered = useMemo(
    () => filterParityCatalog(entries, { oracle, query }),
    [entries, oracle, query],
  );
  const summary = useMemo(() => summarizeParityCatalog(filtered), [filtered]);

  return (
    <section aria-label="Validation parity catalog" className="flex flex-col gap-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by oracle">
          {ORACLES.map((o) => (
            <Button
              key={o}
              size="small"
              variant={oracle === o ? "accent" : "default"}
              onClick={() => setOracle(o)}
            >
              {o === "all" ? "All" : o}
            </Button>
          ))}
        </div>
        <label className="flex items-center gap-1.5" htmlFor="parity-search">
          <span className="sr-only">Search validation parity entries</span>
          <input
            id="parity-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search analysis…"
            className="h-7 rounded border border-separator bg-control px-2 outline-none focus:ring-2 focus:ring-accent"
          />
        </label>
      </div>

      <p className="text-secondary" aria-label="Parity summary">
        {summary.total} entries · {summary.exactMatch} exact · {summary.toleranceMatch} within tolerance ·{" "}
        {summary.documentedDivergence} documented divergence
      </p>

      <div className="overflow-auto rounded border border-separator">
        <table className="w-full border-collapse text-left text-small">
          <thead className="bg-control">
            <tr>
              <th className="border-b border-separator px-2 py-1">Analysis</th>
              <th className="border-b border-separator px-2 py-1">Oracle</th>
              <th className="border-b border-separator px-2 py-1">Metric</th>
              <th className="border-b border-separator px-2 py-1">Tolerance</th>
              <th className="border-b border-separator px-2 py-1">Status</th>
              <th className="border-b border-separator px-2 py-1">Test file</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="border-b border-separator/50 px-2 py-1 text-secondary">
                  No parity entries match this filter.
                </td>
              </tr>
            )}
            {filtered.map((e) => (
              <tr key={e.id}>
                <td className="border-b border-separator/50 px-2 py-1 font-medium">{e.analysis}</td>
                <td className="border-b border-separator/50 px-2 py-1">{e.oracle}</td>
                <td className="border-b border-separator/50 px-2 py-1">{e.metric}</td>
                <td className="border-b border-separator/50 px-2 py-1">{e.tolerance}</td>
                <td className="border-b border-separator/50 px-2 py-1">
                  <span className={`rounded px-1.5 py-0.5 ${STATUS_BADGE[e.status]}`}>{e.status}</span>
                </td>
                <td className="border-b border-separator/50 px-2 py-1 font-mono">{e.testFile}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
