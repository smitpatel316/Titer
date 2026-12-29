import { useState } from "react"; import { createRoot } from "react-dom/client"; import { IchQ3dElementalPdeDialog } from "../../src/components/ich-q3d-elemental-pde-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><IchQ3dElementalPdeDialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
