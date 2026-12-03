import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { PYTHON_INSTRUMENTATION_HARNESS_SOURCE } from "../pythonInstrumentation/instrumenterSource";
import { createCaseError } from "../pythonRunner/caseResult";
import { runProcess } from "../pythonRunner/processExecution";
import { readPhaseResult, type PhaseRead } from "./phaseProtocol";
import {
  buildBaselineResult,
  buildMemoryPhase,
  buildProfilingPhase,
} from "./phaseResults";
import { PYTHON_PROFILING_HARNESS_SOURCE } from "./profilerSource";
import type {
  MemoryPhaseExecution,
  ProfilingCaseExecution,
  ProfilingCaseExecutionInput,
  ProfilingPhaseExecution,
} from "./types";

const PHASE_COUNT = 3;

type Phase = "baseline" | "profiling" | "memory";

export const runProfilingCase = async (
  input: ProfilingCaseExecutionInput,
): Promise<ProfilingCaseExecution> => {
  const name = input.testCase.name ?? `Test ${input.index + 1}`;
  const workspace = await mkdtemp(join(tmpdir(), "zheta-python-profiling-"));

  try {
    const sourcePath = join(workspace, "source.py");
    const harnessPath = join(workspace, "profiler.py");
    const instrumenterPath = join(workspace, "instrumenter.py");

    await writeFile(sourcePath, input.request.code, "utf8");
    await writeFile(harnessPath, PYTHON_PROFILING_HARNESS_SOURCE, "utf8");
    await writeFile(instrumenterPath, PYTHON_INSTRUMENTATION_HARNESS_SOURCE, "utf8");

    const remainingTimeout = (phasesLeft: number): number => {
      const remaining = input.deadline - performance.now();

      if (remaining <= 0) {
        return 0;
      }

      return Math.max(
        1,
        Math.min(input.timeoutMs, Math.floor(remaining / Math.max(1, phasesLeft))),
      );
    };

    const runPhase = async (
      phase: Phase,
      timeoutMs: number,
    ): Promise<PhaseRead | undefined> => {
      if (timeoutMs <= 0) {
        return undefined;
      }

      const payloadPath = join(workspace, `payload-${phase}.json`);
      const resultPath = join(workspace, `result-${phase}-${randomUUID()}.json`);

      await writeFile(
        payloadPath,
        JSON.stringify({
          phase,
          codePath: sourcePath,
          resultPath,
          functionName: input.request.functionName,
          args: input.testCase.args,
          limits: input.limits,
          maxBlocks: input.maxBlocks,
        }),
        "utf8",
      );

      const outcome = await runProcess(
        input.pythonBinary,
        harnessPath,
        payloadPath,
        workspace,
        timeoutMs,
        input.limits.maxOutputBytes,
      );

      return readPhaseResult(resultPath, outcome, timeoutMs, input.limits.maxOutputBytes);
    };

    const baselineRead = await runPhase("baseline", remainingTimeout(PHASE_COUNT));

    if (!baselineRead) {
      const skipped: ProfilingPhaseExecution = {
        status: "skipped",
        durationNs: 0,
        lineMetrics: [],
      };
      const skippedMemory: MemoryPhaseExecution = {
        status: "skipped",
        peakTracedBytes: 0,
        currentTracedBytes: 0,
      };

      return {
        result: {
          index: input.index,
          name,
          status: "timeout",
          expectedOutput: input.testCase.expectedOutput,
          error: createCaseError(
            "RunDeadlineExceeded",
            "The run exceeded its total budget before the baseline started",
          ),
          stdout: "",
          stderr: "",
          durationMs: 0,
        },
        baselineDurationNs: 0,
        profiling: skipped,
        memory: skippedMemory,
      };
    }

    const baseline = buildBaselineResult(baselineRead, input, name);
    const shouldSkipPhases = baselineRead.failure !== undefined;
    const profilingRead = shouldSkipPhases
      ? undefined
      : await runPhase("profiling", remainingTimeout(2));
    const memoryRead = shouldSkipPhases
      ? undefined
      : await runPhase("memory", remainingTimeout(1));
    const blockMap = profilingRead?.parsed?.blockMap;

    return {
      result: baseline.result,
      baselineDurationNs: baseline.baselineDurationNs,
      profiling: buildProfilingPhase(profilingRead),
      memory: buildMemoryPhase(memoryRead),
      ...(blockMap ? { blockMap } : {}),
    };
  } finally {
    await rm(workspace, { recursive: true, force: true }).catch(() => undefined);
  }
};
