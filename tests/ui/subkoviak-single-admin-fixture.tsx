import { useState } from "react";
import { createRoot } from "react-dom/client";
import { SubkoviakSingleAdminPanel } from "../../src/components/subkoviak-single-admin-panel";
import type { TableData } from "../../src/store/types";

function Fixture() {
  const [cols, setCols] = useState(0);
  return (
    <div style={{ padding: 16 }}>
      <SubkoviakSingleAdminPanel onCreateTable={(t: TableData) => setCols(t.columns.length)} />
      <div data-testid="table-cols">{String(cols)}</div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Fixture />);
