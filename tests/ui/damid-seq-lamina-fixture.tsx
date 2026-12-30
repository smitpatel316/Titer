import { createRoot } from "react-dom/client";
import { DamidSeqLaminaDialog } from "../../src/components/damid-seq-lamina-dialog";
createRoot(document.getElementById("root")!).render(<DamidSeqLaminaDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
