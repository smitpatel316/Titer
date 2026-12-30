import { useState } from "react"; import { createRoot } from "react-dom/client"; import { CometAssayDnaDamageDialog } from "../../src/components/comet-assay-dna-damage-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><CometAssayDnaDamageDialog open onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
