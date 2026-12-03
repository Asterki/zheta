import { readFile, stat } from "node:fs/promises";
import type { PythonRunCaseError } from "@shared";

import { createCaseError, createProtocolError } from "../pythonRunner/caseResult";
import type { ProcessOutcome } from "../pythonRunner/types";
import { profilingHarnessResultSchema, type ProfilingHarnessResult } from "./types";

export const MAX_RESULT_BYTES = 4_194_304;

export type PhaseFailure = {
  status: "timeout" | "exception";
  error: PythonRunCaseError;
};

export type PhaseRead = {
  outcome: ProcessOutcome;
  parsed?: ProfilingHarnessResult;
  failure?: PhaseFailure;
};

export const readPhaseResult = async (
  resultPath: string,
  outcome: ProcessOutcome,
  timeoutMs: number,
  maxOutputBytes: number,
): Promise<PhaseRead> => {
  if (outcome.spawnError) {
    return {
      outcome,
      failure: {
        status: "exception",
        error: createCaseError("PythonSpawnError", outcome.spawnError.message),
      },
    };
  }

  if (outcome.outputExceeded) {
    return {
      outcome,
      failure: {
        status: "exception",
        error: createCaseError(
          "OutputLimitExceeded",
          `Output exceeded the ${maxOutputBytes} byte limit`,
        ),
      },
    };
  }

  if (outcome.timedOut) {
    return {
      outcome,
      failure: {
        status: "timeout",
        error: createCaseError(
          "TimeoutError",
          `Execution exceeded the ${timeoutMs}ms limit`,
        ),
      },
    };
  }

  try {
    const resultStats = await stat(resultPath);

    if (resultStats.size > MAX_RESULT_BYTES) {
      return {
        outcome,
        failure: {
          status: "exception",
          error: createCaseError(
            "ResultTooLarge",
            `The serialized result exceeded the ${MAX_RESULT_BYTES} byte limit`,
          ),
        },
      };
    }
  } catch {
    return {
      outcome,
      failure: { status: "exception", error: createProtocolError(outcome) },
    };
  }

  let rawResult: string;

  try {
    rawResult = await readFile(resultPath, "utf8");
  } catch {
    return {
      outcome,
      failure: { status: "exception", error: createProtocolError(outcome) },
    };
  }

  let parsedJson: unknown;

  try {
    parsedJson = JSON.parse(rawResult);
  } catch {
    return {
      outcome,
      failure: { status: "exception", error: createProtocolError(outcome) },
    };
  }

  const parsed = profilingHarnessResultSchema.safeParse(parsedJson);

  if (!parsed.success) {
    return {
      outcome,
      failure: { status: "exception", error: createProtocolError(outcome) },
    };
  }

  return { outcome, parsed: parsed.data };
};
