import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ClarkEvansNnIndexPanel } from "../../src/components/clark-evans-nn-index-panel";
import type { TableData } from "../../src/store/types";

function Fixture() {
  const [cols, setCols] = useState(0);
  return (
    <div style={{ padding: 16 }}>
      <ClarkEvansNnIndexPanel onCreateTable={(t: TableData) => setCols(t.columns.length)} />
      <div data-testid="table-cols">{String(cols)}</div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Fixture />);
