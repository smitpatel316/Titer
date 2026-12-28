import { useState } from "react"; import { createRoot } from "react-dom/client"; import { CentrifugeSucroseGradientDialog } from "../../src/components/centrifuge-sucrose-gradient-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><CentrifugeSucroseGradientDialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
