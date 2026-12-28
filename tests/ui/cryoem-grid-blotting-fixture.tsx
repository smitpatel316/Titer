import { useState } from "react"; import { createRoot } from "react-dom/client"; import { CryoemGridBlottingDialog } from "../../src/components/cryoem-grid-blotting-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><CryoemGridBlottingDialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
