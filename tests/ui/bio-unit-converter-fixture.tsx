import { createRoot } from "react-dom/client";
import { BioUnitConverterDialog } from "../../src/components/bio-unit-converter-dialog";

createRoot(document.getElementById("root")!).render(
  <BioUnitConverterDialog open onClose={() => undefined} />,
);
