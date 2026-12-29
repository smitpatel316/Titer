import { useState } from "react"; import { createRoot } from "react-dom/client"; import { CorrectedElectrolytesDialog } from "../../src/components/corrected-electrolytes-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><CorrectedElectrolytesDialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
