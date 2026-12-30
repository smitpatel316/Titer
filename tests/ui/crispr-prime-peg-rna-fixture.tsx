import { useState } from "react"; import { createRoot } from "react-dom/client"; import { CrisprPrimePegRnaDialog } from "../../src/components/crispr-prime-peg-rna-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><CrisprPrimePegRnaDialog open onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
