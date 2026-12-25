// Visually-hidden semantic summary table for VoiceOver / NVDA (Roadmap Q6-5).
// Uses zero tab stops so keyboard Tab order around GraphView is untouched.
import { clampMaxSeries, describeGraphForScreenReader, type GraphScreenReaderInput } from "./graph-a11y";

const fmt = (v: number | null): string => {
  if (v === null || !Number.isFinite(v)) return "—";
  if (Math.abs(v) >= 1000 || (Math.abs(v) > 0 && Math.abs(v) < 0.001)) return v.toExponential(3);
  return String(Number(v.toPrecision(4)));
};

export function GraphA11ySummary(props: GraphScreenReaderInput) {
  const { ariaLabel, longDescription, rows, truncatedSeries } = describeGraphForScreenReader(props);
  const title = props.title?.trim() || "Untitled graph";
  const maxSeries = clampMaxSeries(props.maxSeriesInSummary);
  const shown = rows.slice(0, maxSeries);

  return (
    <section className="sr-only" aria-label="Accessible graph data summary">
      <p>{longDescription}</p>
      <table>
        <caption>{`${title} — numeric summary (${props.graphType})`}</caption>
        <thead>
          <tr>
            <th scope="col">Series</th>
            <th scope="col">N</th>
            <th scope="col">Min</th>
            <th scope="col">Max</th>
            <th scope="col">Mean</th>
            <th scope="col">Median</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((r, i) => (
            // Index key: two series can share a name (duplicate column
            // titles), and a name key collides (sweep 173 C5).
            <tr key={i}>
              <th scope="row">{r.series}</th>
              <td>{r.n}</td>
              <td>{fmt(r.min)}</td>
              <td>{fmt(r.max)}</td>
              <td>{fmt(r.mean)}</td>
              <td>{fmt(r.median)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {truncatedSeries > 0 && (
        <p>{`${truncatedSeries} additional series omitted from screen-reader summary. (${ariaLabel})`}</p>
      )}
    </section>
  );
}
