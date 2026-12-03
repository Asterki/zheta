import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { pythonValueSchema, type PythonRunCaseResult } from "@shared";

import { createCaseError, createProtocolError } from "../pythonRunner/caseResult";
import { runProcess } from "../pythonRunner/processExecution";
import type { ProcessOutcome } from "../pythonRunner/types";
import { PYTHON_INSTRUMENTATION_HARNESS_SOURCE } from "./instrumenterSource";
import {
  instrumentationHarnessResultSchema,
  type InstrumentationCaseExecution,
  type InstrumentationCaseExecutionInput,
} from "./types";

// Instrumentation results also carry the block map and per-line counters.
const MAX_RESULT_BYTES = 4_194_304;

type CaseBase = Pick<
  PythonRunCaseResult,
  "index" | "name" | "expectedOutput" | "stdout" | "stderr"
>;

const createOutcomeExecution = (
  base: CaseBase,
  outcome: ProcessOutcome,
  status: PythonRunCaseResult["status"],
  error: PythonRunCaseResult["error"],
): InstrumentationCaseExecution => ({
  result: {
    ...base,
    status,
    ...(error ? { error } : {}),
    durationMs: outcome.durationMs,
  },
  instrumentationMs: 0,
  executionMs: outcome.durationMs,
});

export const runInstrumentationCase = async (
  input: InstrumentationCaseExecutionInput,
): Promise<InstrumentationCaseExecution> => {
  const name = input.testCase.name ?? `Test ${input.index + 1}`;
  const workspace = await mkdtemp(join(tmpdir(), "zheta-python-instrumentation-"));

  try {
    const sourcePath = join(workspace, "source.py");
    const instrumentedPath = join(workspace, "instrumented.py");
    const harnessPath = join(workspace, "harness.py");
    const payloadPath = join(workspace, "payload.json");
    const resultPath = join(workspace, `result-${randomUUID()}.json`);

    await writeFile(sourcePath, input.request.code, "utf8");
    await writeFile(harnessPath, PYTHON_INSTRUMENTATION_HARNESS_SOURCE, "utf8");
    await writeFile(
      payloadPath,
      JSON.stringify({
        codePath: sourcePath,
        instrumentedPath,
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
      input.timeoutMs,
      input.limits.maxOutputBytes,
    );

    const base: CaseBase = {
      index: input.index,
      name,
      expectedOutput: input.testCase.expectedOutput,
      stdout: outcome.stdout,
      stderr: outcome.stderr,
    };

    if (outcome.spawnError) {
      return createOutcomeExecution(
        base,
        outcome,
        "exception",
        createCaseError("PythonSpawnError", outcome.spawnError.message),
      );
    }

    if (outcome.outputExceeded) {
      return createOutcomeExecution(
        base,
        outcome,
        "exception",
        createCaseError(
          "OutputLimitExceeded",
          `Output exceeded the ${input.limits.maxOutputBytes} byte limit`,
        ),
      );
    }

    if (outcome.timedOut) {
      return createOutcomeExecution(
        base,
        outcome,
        "timeout",
        createCaseError(
          "TimeoutError",
          `Execution exceeded the ${input.timeoutMs}ms limit`,
        ),
      );
    }

    try {
      const resultStats = await stat(resultPath);

      if (resultStats.size > MAX_RESULT_BYTES) {
        return createOutcomeExecution(
          base,
          outcome,
          "exception",
          createCaseError(
            "ResultTooLarge",
            `The serialized result exceeded the ${MAX_RESULT_BYTES} byte limit`,
          ),
        );
      }
    } catch {
      return createOutcomeExecution(base, outcome, "exception", createProtocolError(outcome));
    }

    let rawResult: string;

    try {
      rawResult = await readFile(resultPath, "utf8");
    } catch {
      return createOutcomeExecution(base, outcome, "exception", createProtocolError(outcome));
    }

    let parsedJson: unknown;

    try {
      parsedJson = JSON.parse(rawResult);
    } catch {
      return createOutcomeExecution(base, outcome, "exception", createProtocolError(outcome));
    }

    const parsed = instrumentationHarnessResultSchema.safeParse(parsedJson);

    if (!parsed.success) {
      return createOutcomeExecution(base, outcome, "exception", createProtocolError(outcome));
    }

    const instrumentation = {
      ...(parsed.data.blockMap ? { blockMap: parsed.data.blockMap } : {}),
      ...(parsed.data.blockMap && parsed.data.counts ? { counts: parsed.data.counts } : {}),
      instrumentationMs: parsed.data.instrumentationMs,
      executionMs: parsed.data.executionMs,
    };

    if (parsed.data.status === "exception") {
      return {
        result: {
          ...base,
          status: "exception",
          error:
            parsed.data.error ??
            createCaseError("PythonException", "The submitted code raised an exception"),
          durationMs: parsed.data.durationMs,
        },
        ...instrumentation,
      };
    }

    const actual = pythonValueSchema.safeParse(parsed.data.actualOutput);

    if (!actual.success) {
      return {
        result: {
          ...base,
          status: "exception",
          error: createCaseError(
            "SerializationError",
            "The function returned a value that is not JSON serializable",
          ),
          durationMs: parsed.data.durationMs,
        },
        ...instrumentation,
      };
    }

    return {
      result: {
        ...base,
        status: isDeepStrictEqual(actual.data, input.testCase.expectedOutput)
          ? "passed"
          : "failed",
        actualOutput: actual.data,
        durationMs: parsed.data.durationMs,
      },
      ...instrumentation,
    };
  } finally {
    await rm(workspace, { recursive: true, force: true }).catch(() => undefined);
  }
};
