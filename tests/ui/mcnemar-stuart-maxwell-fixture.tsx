import { useState } from "react"; import { createRoot } from "react-dom/client"; import { McnemarStuartMaxwellPanel } from "../../src/components/mcnemar-stuart-maxwell-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><McnemarStuartMaxwellPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
