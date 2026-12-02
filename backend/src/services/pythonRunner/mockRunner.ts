import type { PythonRunCaseResult, PythonTestCase } from "@shared";

import { resolvePythonRunLimits } from "./limits";
import { summarizeResults } from "./summary";
import type { PythonRunner } from "./types";

const MOCK_DIRECTIVE_PATTERN = /#\s*zheta:mock=(pass|fail|exception|timeout)/i;

type MockOutcome = "pass" | "fail" | "exception" | "timeout";

const readMockOutcome = (code: string): MockOutcome => {
  const match = MOCK_DIRECTIVE_PATTERN.exec(code);
  const value = match?.[1]?.toLowerCase();

  if (value === "fail" || value === "exception" || value === "timeout") {
    return value;
  }

  return "pass";
};

const buildCaseResult = (
  index: number,
  testCase: PythonTestCase,
  outcome: MockOutcome,
  timeoutMs: number,
): PythonRunCaseResult => {
  const base = {
    index,
    name: testCase.name ?? `Test ${index + 1}`,
    expectedOutput: testCase.expectedOutput,
    stdout: "",
    stderr: "",
  };

  if (outcome === "fail") {
    return {
      ...base,
      status: "failed",
      actualOutput: testCase.expectedOutput === null ? "__mismatch__" : null,
      durationMs: 1,
    };
  }

  if (outcome === "exception") {
    return {
      ...base,
      status: "exception",
      error: {
        type: "MockException",
        message: "Simulated runtime exception from the mock runner",
      },
      durationMs: 1,
    };
  }

  if (outcome === "timeout") {
    return {
      ...base,
      status: "timeout",
      error: {
        type: "TimeoutError",
        message: `Simulated timeout after ${timeoutMs}ms`,
      },
      durationMs: timeoutMs,
    };
  }

  return {
    ...base,
    status: "passed",
    actualOutput: testCase.expectedOutput,
    durationMs: 1,
  };
};

export const createMockRunner = (): PythonRunner => async (request) => {
  const limits = resolvePythonRunLimits(request.limits);
  const outcome = readMockOutcome(request.code);
  const results = request.tests.map((testCase, index) =>
    buildCaseResult(index, testCase, outcome, limits.timeoutMs),
  );
  const durationMs = results.reduce((total, result) => total + result.durationMs, 0);

  return {
    mode: "mock",
    limits,
    results,
    summary: summarizeResults(results, durationMs),
  };
};
