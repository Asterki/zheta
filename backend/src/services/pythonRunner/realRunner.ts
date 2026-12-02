import { execFile } from "node:child_process";
import { z } from "zod";
import type { PythonRunCaseResult } from "@shared";

import { env } from "../../config/env";
import { HttpError } from "../../utils/httpError";
import { runPythonCase } from "./caseExecution";
import { resolvePythonRunLimits } from "./limits";
import { createSemaphore } from "./semaphore";
import { summarizeResults } from "./summary";
import type { PythonRunner } from "./types";

const pythonInfoSchema = z.object({
  executable: z.string().min(1),
  version: z.string().min(1),
});

type PythonInfo = z.infer<typeof pythonInfoSchema>;

const DISCOVERY_SCRIPT =
  'import json, sys; print(json.dumps({"executable": sys.executable, "version": sys.version.split()[0]}))';

const pythonInfoCache = new Map<string, Promise<PythonInfo>>();

const resolvePythonBinary = (): string => {
  const configured = env.PYTHON_RUNNER_PYTHON_BIN?.trim();

  if (configured) {
    return configured;
  }

  return process.platform === "win32" ? "python" : "python3";
};

const discoverPython = (binary: string): Promise<PythonInfo> =>
  new Promise<PythonInfo>((resolve, reject) => {
    execFile(
      binary,
      ["-I", "-S", "-c", DISCOVERY_SCRIPT],
      { timeout: 10_000, windowsHide: true },
      (error, stdout) => {
        if (error) {
          reject(
            new HttpError(
              503,
              `Python runner is unavailable: could not start "${binary}"`,
              error.message,
            ),
          );
          return;
        }

        let parsedJson: unknown;

        try {
          parsedJson = JSON.parse(stdout.trim());
        } catch {
          reject(
            new HttpError(
              503,
              `Python runner is unavailable: "${binary}" returned an unexpected response`,
            ),
          );
          return;
        }

        const parsed = pythonInfoSchema.safeParse(parsedJson);

        if (!parsed.success) {
          reject(
            new HttpError(
              503,
              `Python runner is unavailable: "${binary}" returned an unexpected response`,
            ),
          );
          return;
        }

        resolve(parsed.data);
      },
    );
  });

const getPythonInfo = (binary: string): Promise<PythonInfo> => {
  const cached = pythonInfoCache.get(binary);

  if (cached) {
    return cached;
  }

  const pending = discoverPython(binary).catch((error: unknown) => {
    pythonInfoCache.delete(binary);
    throw error;
  });

  pythonInfoCache.set(binary, pending);
  return pending;
};

const createDeadlineResult = (
  index: number,
  name: string,
  expectedOutput: PythonRunCaseResult["expectedOutput"],
  timeoutMs: number,
): PythonRunCaseResult => ({
  index,
  name,
  status: "timeout",
  expectedOutput,
  error: {
    type: "RunDeadlineExceeded",
    message: `The run exceeded its total budget of ${timeoutMs}ms before this test started`,
  },
  stdout: "",
  stderr: "",
  durationMs: 0,
});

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
