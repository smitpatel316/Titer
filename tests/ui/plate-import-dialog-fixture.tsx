import { useState } from "react";
import { createRoot } from "react-dom/client";
import { PlateImportDialog } from "../../src/components/plate-import-dialog";
import type { MergePlateResult } from "../../src/lib/plate-map";

function Fixture() {
  const [open, setOpen] = useState(true);
  const [imported, setImported] = useState<MergePlateResult | null>(null);
  return (
    <main>
      <PlateImportDialog
        open={open}
        onClose={() => setOpen(false)}
        onImport={(res) => {
          setImported(res);
          setOpen(false);
        }}
      />
      <pre id="imported">{imported ? JSON.stringify({ tableType: imported.tableType, rows: imported.data.rows.length, notes: imported.notes }) : "none"}</pre>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
