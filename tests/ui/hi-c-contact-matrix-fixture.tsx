import { useState } from "react"; import { createRoot } from "react-dom/client"; import { HiCContactMatrixDialog } from "../../src/components/hi-c-contact-matrix-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><HiCContactMatrixDialog open onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
