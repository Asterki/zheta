import { isDeepStrictEqual } from "node:util";
import type {
  PythonBlockMap,
  PythonProfilingCase,
  PythonProfilingData,
  PythonProfilingLineMetric,
  PythonProfilingMetrics,
  PythonProfilingTotals,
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
import { buildProfilingBlocks } from "./blocks";
import { runProfilingCase } from "./caseExecution";
import {
  PYTHON_PROFILING_LIMITATIONS,
  PYTHON_PROFILING_MEMORY_SCOPE,
  PYTHON_PROFILING_RUNS,
  PYTHON_PROFILING_TOOLS,
  PYTHON_PROFILING_UNITS,
} from "./metadata";
import type { ProfilingCaseExecution, PythonProfilingRunner } from "./types";

type CaseSnapshot = {
  name: string;
  execution?: ProfilingCaseExecution;
};

const emptyTotals = (): PythonProfilingTotals => ({
  lineHits: 0,
  selfTimeNs: 0,
  timeUnit: "nanoseconds",
});

const toLineMetrics = (execution: ProfilingCaseExecution): PythonProfilingLineMetric[] =>
  execution.profiling.lineMetrics.map((metric) => ({
    line: metric.line,
    hits: metric.hits,
    selfTimeNs: metric.selfTimeNs,
    timeUnit: "nanoseconds",
  }));

const buildProfilingCase = (
  index: number,
  snapshot: CaseSnapshot,
  blockMap: PythonBlockMap | undefined,
): PythonProfilingCase => {
  const execution = snapshot.execution;
  const lineMetrics = execution ? toLineMetrics(execution) : [];
  const totalsFromLines = lineMetrics.reduce<PythonProfilingTotals>(
    (totals, metric) => ({
      lineHits: totals.lineHits + metric.hits,
      selfTimeNs: totals.selfTimeNs + metric.selfTimeNs,
      timeUnit: "nanoseconds",
    }),
    emptyTotals(),
  );
  const aggregate =
    execution && blockMap && execution.profiling.status === "measured"
      ? buildProfilingBlocks(blockMap, execution.profiling.lineMetrics)
      : undefined;

  const profiling: PythonProfilingMetrics = execution
    ? {
        status: execution.profiling.status,
        durationNs: execution.profiling.durationNs,
        lineMetrics,
        blocks: aggregate?.blocks ?? [],
        totals: aggregate?.totals ?? totalsFromLines,
        ...(execution.profiling.error ? { error: execution.profiling.error } : {}),
      }
    : {
        status: "skipped",
        durationNs: 0,
        lineMetrics: [],
        blocks: [],
        totals: emptyTotals(),
      };

  return {
    index,
    name: snapshot.name,
    baseline: {
      durationNs: execution?.baselineDurationNs ?? 0,
      timeUnit: "nanoseconds",
    },
    profiling,
    memory: execution
      ? {
          ...execution.memory,
          unit: "bytes",
        }
      : {
          status: "skipped",
          peakTracedBytes: 0,
          currentTracedBytes: 0,
          unit: "bytes",
        },
  };
};

export const createRealProfilingRunner = (): PythonProfilingRunner => {
  const semaphore = createSemaphore(env.PYTHON_RUNNER_MAX_CONCURRENCY);

  const runner: PythonProfilingRunner = async (request: PythonRunRequest) => {
    const release = await semaphore.acquire(env.PYTHON_RUNNER_QUEUE_TIMEOUT_MS);

    try {
      const limits = resolvePythonRunLimits(request.limits);
      const pythonBinary = resolvePythonBinary();
      const python = await getPythonInfo(pythonBinary);
      const deadline = performance.now() + env.PYTHON_PROFILING_MAX_TOTAL_MS;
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
              env.PYTHON_PROFILING_MAX_TOTAL_MS,
            ),
          );
          snapshots.push({ name });
          continue;
        }

        const execution = await runProfilingCase({
          request,
          testCase,
          index,
          limits,
          timeoutMs: Math.max(1, Math.min(limits.timeoutMs, Math.floor(remaining))),
          deadline,
          pythonBinary: python.executable,
          maxBlocks: env.PYTHON_PROFILING_MAX_BLOCKS,
        });

        if (execution.blockMap) {
          if (!blockMap) {
            blockMap = execution.blockMap;
          } else if (!isDeepStrictEqual(blockMap, execution.blockMap)) {
            throw new HttpError(
              502,
              "Python profiling produced inconsistent block maps for the same source",
            );
          }
        }

        results.push(execution.result);
        snapshots.push({ name, execution });
      }

      return {
        mode: "real",
        pythonVersion: `Python ${python.version}`,
        limits,
        results,
        summary: summarizeResults(results, performance.now() - startedAt),
        ...(blockMap ? { blockMap } : {}),
        runs: PYTHON_PROFILING_RUNS,
        tools: PYTHON_PROFILING_TOOLS,
        units: PYTHON_PROFILING_UNITS,
        memoryScope: PYTHON_PROFILING_MEMORY_SCOPE,
        limitations: PYTHON_PROFILING_LIMITATIONS,
        cases: snapshots.map((snapshot, index) =>
          buildProfilingCase(index, snapshot, blockMap),
        ),
      };
    } finally {
      release();
    }
  };

  return runner;
};

const defaultRunner: PythonProfilingRunner = createRealProfilingRunner();

export const executePythonProfiling = (
  request: PythonRunRequest,
  runner: PythonProfilingRunner = defaultRunner,
): Promise<PythonProfilingData> => runner(request);
