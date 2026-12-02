import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { pythonValueSchema, type PythonRunCaseResult } from "@shared";

import { createCaseError, createProtocolError } from "./caseResult";
import { PYTHON_HARNESS_SOURCE } from "./harnessSource";
import { runProcess } from "./processExecution";
import { harnessResultSchema, type PythonCaseExecutionInput } from "./types";

const MAX_RESULT_BYTES = 1_048_576;

export const runPythonCase = async (
  input: PythonCaseExecutionInput,
): Promise<PythonRunCaseResult> => {
  const name = input.testCase.name ?? `Test ${input.index + 1}`;
  const workspace = await mkdtemp(join(tmpdir(), "zheta-python-runner-"));

  try {
    const solutionPath = join(workspace, "solution.py");
    const harnessPath = join(workspace, "harness.py");
    const payloadPath = join(workspace, "payload.json");
    const resultPath = join(workspace, `result-${randomUUID()}.json`);

    await writeFile(solutionPath, input.request.code, "utf8");
    await writeFile(harnessPath, PYTHON_HARNESS_SOURCE, "utf8");
    await writeFile(
      payloadPath,
      JSON.stringify({
        codePath: solutionPath,
        resultPath,
        functionName: input.request.functionName,
        args: input.testCase.args,
        limits: input.limits,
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

    const base = {
      index: input.index,
      name,
      expectedOutput: input.testCase.expectedOutput,
      stdout: outcome.stdout,
      stderr: outcome.stderr,
    };

    if (outcome.spawnError) {
      return {
        ...base,
        status: "exception",
        error: createCaseError("PythonSpawnError", outcome.spawnError.message),
        durationMs: outcome.durationMs,
      };
    }

    if (outcome.outputExceeded) {
      return {
        ...base,
        status: "exception",
        error: createCaseError(
          "OutputLimitExceeded",
          `Output exceeded the ${input.limits.maxOutputBytes} byte limit`,
        ),
        durationMs: outcome.durationMs,
      };
    }

    if (outcome.timedOut) {
      return {
        ...base,
        status: "timeout",
        error: createCaseError(
          "TimeoutError",
          `Execution exceeded the ${input.timeoutMs}ms limit`,
        ),
        durationMs: outcome.durationMs,
      };
    }

    try {
      const resultStats = await stat(resultPath);

      if (resultStats.size > MAX_RESULT_BYTES) {
        return {
          ...base,
          status: "exception",
          error: createCaseError(
            "ResultTooLarge",
            `The serialized result exceeded the ${MAX_RESULT_BYTES} byte limit`,
          ),
          durationMs: outcome.durationMs,
        };
      }
    } catch {
      return {
        ...base,
        status: "exception",
        error: createProtocolError(outcome),
        durationMs: outcome.durationMs,
      };
    }

    let rawResult: string;

    try {
      rawResult = await readFile(resultPath, "utf8");
    } catch {
      return {
        ...base,
        status: "exception",
        error: createProtocolError(outcome),
        durationMs: outcome.durationMs,
      };
    }

    let parsedJson: unknown;

    try {
      parsedJson = JSON.parse(rawResult);
    } catch {
      return {
        ...base,
        status: "exception",
        error: createProtocolError(outcome),
        durationMs: outcome.durationMs,
      };
    }

    const parsed = harnessResultSchema.safeParse(parsedJson);

    if (!parsed.success) {
      return {
        ...base,
        status: "exception",
        error: createProtocolError(outcome),
        durationMs: outcome.durationMs,
      };
    }

    if (parsed.data.status === "exception") {
      return {
        ...base,
        status: "exception",
        error:
          parsed.data.error ??
          createCaseError("PythonException", "The submitted code raised an exception"),
        durationMs: parsed.data.durationMs,
      };
    }

    const actual = pythonValueSchema.safeParse(parsed.data.actualOutput);

    if (!actual.success) {
      return {
        ...base,
        status: "exception",
        error: createCaseError(
          "SerializationError",
          "The function returned a value that is not JSON serializable",
        ),
        durationMs: parsed.data.durationMs,
      };
    }

    return {
      ...base,
      status: isDeepStrictEqual(actual.data, input.testCase.expectedOutput) ? "passed" : "failed",
      actualOutput: actual.data,
      durationMs: parsed.data.durationMs,
    };
  } finally {
    await rm(workspace, { recursive: true, force: true }).catch(() => undefined);
  }
};
