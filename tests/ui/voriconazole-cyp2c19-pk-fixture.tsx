import { useState } from "react"; import { createRoot } from "react-dom/client"; import { VoriconazoleCyp2c19PkDialog } from "../../src/components/voriconazole-cyp2c19-pk-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><VoriconazoleCyp2c19PkDialog open onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
