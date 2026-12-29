import { useState } from "react"; import { createRoot } from "react-dom/client"; import { CarrHausnerFlowDialog } from "../../src/components/carr-hausner-flow-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><CarrHausnerFlowDialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
