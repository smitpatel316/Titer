import type { McpJob } from "../native";

/** `Job <id> (<action>) …` plain-language error prefix shared by MCP dispatchers. */
export const jobErr = (job: McpJob, message: string) => new Error(`Job ${job.job_id} (${job.action}) ${message}`);

/** Read a job's arguments object, or throw a plain error when missing/non-object. */
export function argsOf(job: McpJob): Record<string, unknown> {
  const args = job.args as Record<string, unknown> | null | undefined;
  if (!args || typeof args !== "object" || Array.isArray(args))
    throw jobErr(job, "has no arguments object.");
  return args;
}

/** Require a wired store action for a job, or throw a plain error. */
export function need<T>(job: McpJob, action: T | undefined, verb: string): T {
  if (!action) throw jobErr(job, `this window can't ${verb} (no store action wired for it).`);
  return action;
}
