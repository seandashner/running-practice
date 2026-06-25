// Shared CLI plumbing: flag parsing, a typed error for friendly failures, JSON
// parsing with guardrails, and one run-as-script guard.
//
// The guard is what makes every script import-safe: importing a module must have
// no side effects (no auto-run, no process.exit), which is exactly what lets the
// test suite import the logic and exercise it.

import { pathToFileURL } from "node:url";

/** Throw this for an expected, user-facing failure; runAsScript prints it and exits 1. */
export class CliError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CliError";
  }
}

/** Value of `--flag value`, or undefined. Pass process.argv.slice(2). */
export function getFlag(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

/** Whether a bare `--flag` is present. */
export function hasFlag(args: string[], name: string): boolean {
  return args.includes(name);
}

/** JSON.parse with a friendly error and an optional shape check. */
export function parseJson<T>(raw: string, label: string, check?: (v: unknown) => v is T): T {
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch (e) {
    throw new CliError(`${label}: not valid JSON — ${(e as Error).message}`);
  }
  if (check && !check(v)) throw new CliError(`${label}: JSON did not match the expected shape.`);
  return v as T;
}

/**
 * Run `main` only when this module is the entry point (so imports stay
 * side-effect-free). A thrown CliError prints its message and exits 1; any other
 * error propagates with its stack, as a bug should.
 */
export function runAsScript(importMetaUrl: string, main: () => void | Promise<void>): void {
  const entry = process.argv[1] ? pathToFileURL(process.argv[1]).href : "";
  if (importMetaUrl !== entry) return;
  Promise.resolve()
    .then(main)
    .catch((err: unknown) => {
      if (err instanceof CliError) {
        console.error(err.message);
        process.exit(1);
      }
      throw err;
    });
}
