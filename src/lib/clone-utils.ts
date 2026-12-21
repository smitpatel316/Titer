/** Deep-clone a JSON-serializable value (preserving `undefined`). */
export const deepCopy = <T>(value: T): T =>
  value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);

/** `base`, or `base 2`, `base 3`… when a sibling already has it. */
export function uniqueName(base: string, taken: readonly string[]): string {
  let name = base;
  for (let i = 2; taken.includes(name); i++) name = `${base} ${i}`;
  return name;
}
