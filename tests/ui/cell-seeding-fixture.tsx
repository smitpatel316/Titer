import { createRoot } from "react-dom/client";
import { CellSeedingDialog } from "../../src/components/cell-seeding-dialog";

createRoot(document.getElementById("root")!).render(
  <CellSeedingDialog open onClose={() => undefined} />,
);
