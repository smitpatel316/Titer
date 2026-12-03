# Workflow recipes

The workflow core describes reusable import, clean, analysis, graph, and
export recipes for Titer. It validates step references, expected table
shapes, column bindings, and parameters before replay. Steps report success,
skipped dependencies, and errors so the caller can identify the first
operation that needs attention.

Developers can start with the ELISA example in
`src/workflows/examples/elisa-day.ts`. The workflow JSON stores declared
inputs and ordered operations. Bind inputs by stable column references or
the recorded table structure. Use the engine's `WorkflowHost` interface
to supply app operations and `runWorkflow` to run the recipe. The included
host fixture demonstrates a complete run and its analysis output.

Run `npm run test:workflows` to verify serialization, recording, binding,
validation, editing, replay, and import-trigger matching. The same checks
run as part of `npm test`.
