import { useState } from "react"; import { createRoot } from "react-dom/client"; import { AaGradientPfDialog } from "../../src/components/aa-gradient-pf-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><AaGradientPfDialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
