import type { PythonRunCaseError, PythonRunCaseResult } from "@shared";

import type { ProcessOutcome } from "./types";

const MAX_PROTOCOL_DETAIL_CHARS = 500;

export const createCaseError = (
  type: string,
  message: string,
  traceback?: string,
): PythonRunCaseError => ({
  type,
  message,
  ...(traceback ? { traceback } : {}),
});

export const createProtocolError = (
  outcome: ProcessOutcome,
): PythonRunCaseResult["error"] => {
  const detail = outcome.stderr.trim().slice(0, MAX_PROTOCOL_DETAIL_CHARS);
  const suffix = detail.length > 0 ? `: ${detail}` : "";

  return createCaseError(
    "RunnerProtocolError",
    `Python runner did not produce a valid result (exit code ${outcome.exitCode ?? "unknown"})${suffix}`,
  );
};
