import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Gam3dCryosectionQcDialog } from "../../src/components/gam-3d-cryosection-qc-dialog";
import type { TableData } from "../../src/store/types";

function Fixture() {
  const [cols, setCols] = useState(0);
  return (
    <div style={{ padding: 16 }}>
      <Gam3dCryosectionQcDialog open onClose={() => {}} onCreateTable={(t: TableData) => setCols(t.columns.length)} />
      <div data-testid="table-cols">{String(cols)}</div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Fixture />);
