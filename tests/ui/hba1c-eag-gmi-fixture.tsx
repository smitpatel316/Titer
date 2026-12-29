import { useState } from "react"; import { createRoot } from "react-dom/client"; import { Hba1cEagGmiDialog } from "../../src/components/hba1c-eag-gmi-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><Hba1cEagGmiDialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
