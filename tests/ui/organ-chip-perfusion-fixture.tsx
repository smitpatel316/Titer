import { useState } from "react"; import { createRoot } from "react-dom/client"; import { OrganChipPerfusionDialog } from "../../src/components/organ-chip-perfusion-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><OrganChipPerfusionDialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
