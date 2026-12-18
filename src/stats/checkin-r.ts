// Check-in-R execution (seq 941): run a bundle's webR twin — the same
// recomputation the exported script performs — through the app's one R engine
// and compare with Titer's reported values. Keeping the executor injectable
// lets tests drive it with a recorded/mocked evaluator headlessly, while the
// app always uses `evalNamedVector` (the engine window in the native app).
import {
  compareCheckInR,
  type CheckInRBundle,
  type CheckInRReport,
} from "../lib/checkin-r";
import { ensurePackages, evalNamedVector, type RVector } from "./webr";

export type CheckInREvaluator = (code: string) => Promise<RVector>;

/** Recompute `bundle` in R (installing its packages first) and verdict each quantity. */
export async function runCheckInR(
  bundle: CheckInRBundle,
  evaluate: CheckInREvaluator = evalNamedVector,
): Promise<CheckInRReport> {
  if (bundle.requiredPackages.length) await ensurePackages(bundle.requiredPackages);
  const values = await evaluate(bundle.webRCode);
  return compareCheckInR(bundle, values);
}
