import { createRoot } from "react-dom/client";
import { IsoniazidRifampinTdmDialog } from "../../src/components/isoniazid-rifampin-tdm-dialog";
createRoot(document.getElementById("root")!).render(<IsoniazidRifampinTdmDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
