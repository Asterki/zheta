import { isDeepStrictEqual } from "node:util";
import type {
  PythonBlockMap,
  PythonInstrumentationCase,
  PythonInstrumentationData,
  PythonRunCaseResult,
  PythonRunRequest,
} from "@shared";

import { env } from "../../config/env";
import { HttpError } from "../../utils/httpError";
import { createDeadlineResult } from "../pythonRunner/caseResult";
import { resolvePythonRunLimits } from "../pythonRunner/limits";
import { getPythonInfo, resolvePythonBinary } from "../pythonRunner/pythonInterpreter";
import { createSemaphore } from "../pythonRunner/semaphore";
import { summarizeResults } from "../pythonRunner/summary";
import { runInstrumentationCase } from "./caseExecution";
import { buildBlockCounts } from "./counts";
import type { InstrumentationCaseExecution, PythonInstrumentationRunner } from "./types";

type CaseSnapshot = {
  name: string;
  execution?: InstrumentationCaseExecution;
};

const buildInstrumentationCase = (
  index: number,
  name: string,
  blockMap: PythonBlockMap | undefined,
  execution: InstrumentationCaseExecution | undefined,
): PythonInstrumentationCase => {
  if (!blockMap) {
    return {
      index,
      name,
      totals: { lineEvents: 0, blockIterations: 0 },
      blocks: [],
      lineEventsByLine: [],
      instrumentationMs: execution?.instrumentationMs ?? 0,
      executionMs: execution?.executionMs ?? 0,
    };
  }

  const counts = buildBlockCounts(blockMap, execution?.counts);

  return {
    index,
    name,
    totals: counts.totals,
    blocks: counts.blocks,
    lineEventsByLine: counts.lineEventsByLine,
    instrumentationMs: execution?.instrumentationMs ?? 0,
    executionMs: execution?.executionMs ?? 0,
  };
};

export const createRealInstrumentationRunner = (): PythonInstrumentationRunner => {
  const semaphore = createSemaphore(env.PYTHON_RUNNER_MAX_CONCURRENCY);

  return async (request: PythonRunRequest): Promise<PythonInstrumentationData> => {
    const release = await semaphore.acquire(env.PYTHON_RUNNER_QUEUE_TIMEOUT_MS);

    try {
      const limits = resolvePythonRunLimits(request.limits);
      const pythonBinary = resolvePythonBinary();
      const python = await getPythonInfo(pythonBinary);
      const deadline = performance.now() + env.PYTHON_INSTRUMENTATION_MAX_TOTAL_MS;
      const startedAt = performance.now();
      const results: PythonRunCaseResult[] = [];
      const snapshots: CaseSnapshot[] = [];
      let blockMap: PythonBlockMap | undefined;

      for (const [index, testCase] of request.tests.entries()) {
        const name = testCase.name ?? `Test ${index + 1}`;
        const remaining = deadline - performance.now();

        if (remaining <= 0) {
          results.push(
            createDeadlineResult(
              index,
              name,
              testCase.expectedOutput,
              env.PYTHON_INSTRUMENTATION_MAX_TOTAL_MS,
            ),
          );
          snapshots.push({ name });
          continue;
        }

        const execution = await runInstrumentationCase({
          request,
          testCase,
          index,
          limits,
          timeoutMs: Math.max(1, Math.min(limits.timeoutMs, Math.floor(remaining))),
          pythonBinary: python.executable,
          maxBlocks: env.PYTHON_INSTRUMENTATION_MAX_BLOCKS,
        });

        if (execution.blockMap) {
          if (!blockMap) {
            blockMap = execution.blockMap;
          } else if (!isDeepStrictEqual(blockMap, execution.blockMap)) {
            throw new HttpError(
              502,
              "Python instrumentation produced inconsistent block maps for the same source",
            );
          }
        }

        results.push(execution.result);
        snapshots.push({ name, execution });
      }

      const cases = snapshots.map((snapshot, index) =>
        buildInstrumentationCase(index, snapshot.name, blockMap, snapshot.execution),
      );

      return {
        mode: "real",
        pythonVersion: `Python ${python.version}`,
        limits,
        results,
        summary: summarizeResults(results, performance.now() - startedAt),
        ...(blockMap ? { blockMap } : {}),
        cases,
      };
    } finally {
      release();
    }
  };
};

const defaultRunner: PythonInstrumentationRunner = createRealInstrumentationRunner();

export const executePythonInstrumentation = (
  request: PythonRunRequest,
  runner: PythonInstrumentationRunner = defaultRunner,
): Promise<PythonInstrumentationData> => runner(request);
