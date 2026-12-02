import type { PythonRunCaseResult } from "@shared";

import { env } from "../../config/env";
import { createDeadlineResult } from "./caseResult";
import { runPythonCase } from "./caseExecution";
import { resolvePythonRunLimits } from "./limits";
import { getPythonInfo, resolvePythonBinary } from "./pythonInterpreter";
import { createSemaphore } from "./semaphore";
import { summarizeResults } from "./summary";
import type { PythonRunner } from "./types";

export const createRealRunner = (): PythonRunner => {
  const semaphore = createSemaphore(env.PYTHON_RUNNER_MAX_CONCURRENCY);

  const runner: PythonRunner = async (request) => {
    const release = await semaphore.acquire(env.PYTHON_RUNNER_QUEUE_TIMEOUT_MS);

    try {
      const limits = resolvePythonRunLimits(request.limits);
      const pythonBinary = resolvePythonBinary();
      const python = await getPythonInfo(pythonBinary);
      const deadline = performance.now() + env.PYTHON_RUNNER_MAX_TOTAL_MS;
      const startedAt = performance.now();
      const results: PythonRunCaseResult[] = [];

      for (const [index, testCase] of request.tests.entries()) {
        const name = testCase.name ?? `Test ${index + 1}`;
        const remaining = deadline - performance.now();

        if (remaining <= 0) {
          results.push(
            createDeadlineResult(
              index,
              name,
              testCase.expectedOutput,
              env.PYTHON_RUNNER_MAX_TOTAL_MS,
            ),
          );
          continue;
        }

        results.push(
          await runPythonCase({
            request,
            testCase,
            index,
            limits,
            timeoutMs: Math.max(1, Math.min(limits.timeoutMs, Math.floor(remaining))),
            pythonBinary: python.executable,
          }),
        );
      }

      const durationMs = performance.now() - startedAt;

      return {
        mode: "real",
        pythonVersion: `Python ${python.version}`,
        limits,
        results,
        summary: summarizeResults(results, durationMs),
      };
    } finally {
      release();
    }
  };

  return runner;
};
