import { useState } from "react"; import { createRoot } from "react-dom/client"; import { PkMichaelisMentenNonlinearDialog } from "../../src/components/pk-michaelis-menten-nonlinear-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><PkMichaelisMentenNonlinearDialog open onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
