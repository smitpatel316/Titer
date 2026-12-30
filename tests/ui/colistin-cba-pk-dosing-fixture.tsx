import { useState } from "react"; import { createRoot } from "react-dom/client"; import { ColistinCbaPkDosingDialog } from "../../src/components/colistin-cba-pk-dosing-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><ColistinCbaPkDosingDialog open onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
