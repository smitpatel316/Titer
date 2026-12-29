import { useState } from "react"; import { createRoot } from "react-dom/client"; import { ViralClearanceLrvDialog } from "../../src/components/viral-clearance-lrv-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><ViralClearanceLrvDialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
