import type { PythonRunCaseResult, PythonRunSummary } from "@shared";

export const summarizeResults = (
  results: PythonRunCaseResult[],
  durationMs: number,
): PythonRunSummary => {
  const summary: PythonRunSummary = {
    total: results.length,
    passed: 0,
    failed: 0,
    exceptions: 0,
    timeouts: 0,
    durationMs,
  };

  for (const result of results) {
    if (result.status === "passed") {
      summary.passed += 1;
    } else if (result.status === "failed") {
      summary.failed += 1;
    } else if (result.status === "exception") {
      summary.exceptions += 1;
    } else {
      summary.timeouts += 1;
    }
  }

  return summary;
};
