import { useState } from "react";
import { createRoot } from "react-dom/client";
import { DaviesBouldinIndexPanel } from "../../src/components/davies-bouldin-index-panel";
import type { TableData } from "../../src/store/types";

function Fixture() {
  const [cols, setCols] = useState(0);
  return (
    <div style={{ padding: 16 }}>
      <DaviesBouldinIndexPanel onCreateTable={(t: TableData) => setCols(t.columns.length)} />
      <div data-testid="table-cols">{String(cols)}</div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Fixture />);
