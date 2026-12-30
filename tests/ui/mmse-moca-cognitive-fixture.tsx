import { useState } from "react"; import { createRoot } from "react-dom/client"; import { MmseMocaDialog } from "../../src/components/mmse-moca-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><MmseMocaDialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
