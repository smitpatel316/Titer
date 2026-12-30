import { useState } from "react"; import { createRoot } from "react-dom/client"; import { SingleCellMultipletPoissonDialog } from "../../src/components/single-cell-multiplet-poisson-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><SingleCellMultipletPoissonDialog open onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
