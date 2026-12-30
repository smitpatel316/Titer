import { useState } from "react"; import { createRoot } from "react-dom/client"; import { MeropenemExtendedInfusionDialog } from "../../src/components/meropenem-extended-infusion-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><MeropenemExtendedInfusionDialog open onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
