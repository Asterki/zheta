import { isDeepStrictEqual } from "node:util";
import { pythonValueSchema, type PythonRunCaseResult } from "@shared";

import { createCaseError, createProtocolError } from "../pythonRunner/caseResult";
import type { PhaseRead } from "./phaseProtocol";
import type {
  MemoryPhaseExecution,
  ProfilingCaseExecutionInput,
  ProfilingPhaseExecution,
} from "./types";

type CaseBase = Pick<
  PythonRunCaseResult,
  "index" | "name" | "expectedOutput" | "stdout" | "stderr"
>;

export const buildBaselineResult = (
  read: PhaseRead,
  input: ProfilingCaseExecutionInput,
  name: string,
): { result: PythonRunCaseResult; baselineDurationNs: number } => {
  const base: CaseBase = {
    index: input.index,
    name,
    expectedOutput: input.testCase.expectedOutput,
    stdout: read.outcome.stdout,
    stderr: read.outcome.stderr,
  };

  if (read.failure) {
    return {
      result: {
        ...base,
        status: read.failure.status,
        error: read.failure.error,
        durationMs: read.outcome.durationMs,
      },
      baselineDurationNs: 0,
    };
  }

  const parsed = read.parsed;

  if (!parsed) {
    return {
      result: {
        ...base,
        status: "exception",
        error: createProtocolError(read.outcome),
        durationMs: read.outcome.durationMs,
      },
      baselineDurationNs: 0,
    };
  }

  const durationMs = parsed.callDurationNs / 1_000_000;

  if (parsed.status === "exception") {
    return {
      result: {
        ...base,
        status: "exception",
        error:
          parsed.error ??
          createCaseError("PythonException", "The submitted code raised an exception"),
        durationMs,
      },
      baselineDurationNs: parsed.callDurationNs,
    };
  }

  const actual = pythonValueSchema.safeParse(parsed.actualOutput);

  if (!actual.success) {
    return {
      result: {
        ...base,
        status: "exception",
        error: createCaseError(
          "SerializationError",
          "The function returned a value that is not JSON serializable",
        ),
        durationMs,
      },
      baselineDurationNs: parsed.callDurationNs,
    };
  }

  return {
    result: {
      ...base,
      status: isDeepStrictEqual(actual.data, input.testCase.expectedOutput)
        ? "passed"
        : "failed",
      actualOutput: actual.data,
      durationMs,
    },
    baselineDurationNs: parsed.callDurationNs,
  };
};

export const buildProfilingPhase = (
  read: PhaseRead | undefined,
): ProfilingPhaseExecution => {
  if (!read) {
    return { status: "skipped", durationNs: 0, lineMetrics: [] };
  }

  if (read.failure) {
    return {
      status: "error",
      durationNs: 0,
      lineMetrics: [],
      error: read.failure.error,
    };
  }

  const parsed = read.parsed;

  if (!parsed) {
    return {
      status: "error",
      durationNs: 0,
      lineMetrics: [],
      error: createProtocolError(read.outcome),
    };
  }

  if (parsed.lineMetrics === undefined) {
    return {
      status: "error",
      durationNs: parsed.callDurationNs,
      lineMetrics: [],
      error:
        parsed.error ??
        createCaseError("ProfilingUnavailable", "Line metrics were not produced"),
    };
  }

  return {
    status: "measured",
    durationNs: parsed.callDurationNs,
    lineMetrics: parsed.lineMetrics,
  };
};

export const buildMemoryPhase = (read: PhaseRead | undefined): MemoryPhaseExecution => {
  if (!read) {
    return {
      status: "skipped",
      peakTracedBytes: 0,
      currentTracedBytes: 0,
    };
  }

  if (read.failure) {
    return {
      status: "error",
      peakTracedBytes: 0,
      currentTracedBytes: 0,
      error: read.failure.error,
    };
  }

  const parsed = read.parsed;

  if (!parsed) {
    return {
      status: "error",
      peakTracedBytes: 0,
      currentTracedBytes: 0,
      error: createProtocolError(read.outcome),
    };
  }

  if (!parsed.memory) {
    return {
      status: "error",
      peakTracedBytes: 0,
      currentTracedBytes: 0,
      error:
        parsed.error ??
        createCaseError("MemoryUnavailable", "Traced memory was not produced"),
    };
  }

  return {
    status: "measured",
    peakTracedBytes: parsed.memory.peakTracedBytes,
    currentTracedBytes: parsed.memory.currentTracedBytes,
  };
};
