import { useState } from "react"; import { createRoot } from "react-dom/client"; import { GlasgowComaDialog } from "../../src/components/glasgow-coma-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><GlasgowComaDialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
