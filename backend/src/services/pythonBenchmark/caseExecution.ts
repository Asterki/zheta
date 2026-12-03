import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BenchmarkSample } from "@shared";

import { HttpError } from "../../utils/httpError";
import { runProcess } from "../pythonRunner/processExecution";
import type { ProcessOutcome } from "../pythonRunner/types";
import { PYTHON_BENCHMARK_HARNESS_SOURCE } from "./benchmarkHarnessSource";
import {
  benchmarkHarnessResultSchema,
  type BenchmarkSizeExecution,
  type BenchmarkSizeFailure,
  type BenchmarkSizeInput,
} from "./types";

const MAX_RESULT_BYTES = 1_048_576;
const MAX_DETAIL_CHARS = 500;

const describeFailure = (message: string, outcome: ProcessOutcome): string => {
  const stderr = outcome.stderr.trim().slice(0, MAX_DETAIL_CHARS);

  return stderr.length > 0 ? `${message}: ${stderr}` : message;
};

const failure = (
  reason: BenchmarkSizeFailure["reason"],
  message: string,
): BenchmarkSizeExecution => ({
  samples: [],
  failure: { reason, message },
});

export const runBenchmarkSize = async (
  input: BenchmarkSizeInput,
): Promise<BenchmarkSizeExecution> => {
  const workspace = await mkdtemp(join(tmpdir(), "zheta-python-benchmark-"));

  try {
    const solutionPath = join(workspace, "solution.py");
    const harnessPath = join(workspace, "benchmark.py");
    const payloadPath = join(workspace, "payload.json");
    const resultPath = join(workspace, `result-${randomUUID()}.json`);

    await writeFile(solutionPath, input.request.code, "utf8");
    await writeFile(harnessPath, PYTHON_BENCHMARK_HARNESS_SOURCE, "utf8");
    await writeFile(
      payloadPath,
      JSON.stringify({
        codePath: solutionPath,
        resultPath,
        functionName: input.request.functionName,
        size: input.size,
        familyId: input.family.id,
        familyKind: input.family.kind,
        generator: input.request.generator,
        seed: input.request.seed,
        repetitions: input.request.repetitions,
        warmupRepetitions: input.request.warmupRepetitions,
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

    if (outcome.spawnError) {
      throw new HttpError(
        503,
        `Python benchmark is unavailable: ${outcome.spawnError.message}`,
      );
    }

    if (outcome.outputExceeded) {
      return failure(
        "output-limit",
        `Output exceeded the ${input.limits.maxOutputBytes} byte limit at size ${input.size}`,
      );
    }

    if (outcome.timedOut) {
      return failure(
        "timeout",
        `Size ${input.size} exceeded the ${input.timeoutMs}ms limit`,
      );
    }

    const resultStats = await stat(resultPath).catch(() => undefined);

    if (!resultStats) {
      const isResourceFailure =
        outcome.signal !== null || outcome.exitCode === 134 || outcome.exitCode === 137;

      return failure(
        isResourceFailure ? "resource-limit" : "protocol-error",
        describeFailure(
          `Benchmark process produced no result at size ${input.size}`,
          outcome,
        ),
      );
    }

    if (resultStats.size > MAX_RESULT_BYTES) {
      return failure(
        "protocol-error",
        `The benchmark result exceeded the ${MAX_RESULT_BYTES} byte limit`,
      );
    }

    let rawResult: string;

    try {
      rawResult = await readFile(resultPath, "utf8");
    } catch {
      return failure(
        "protocol-error",
        `Could not read the benchmark result at size ${input.size}`,
      );
    }

    let parsedJson: unknown;

    try {
      parsedJson = JSON.parse(rawResult);
    } catch {
      return failure(
        "protocol-error",
        `The benchmark result is not valid JSON at size ${input.size}`,
      );
    }

    const parsed = benchmarkHarnessResultSchema.safeParse(parsedJson);

    if (!parsed.success) {
      return failure(
        "protocol-error",
        `The benchmark harness returned an invalid result at size ${input.size}`,
      );
    }

    const result = parsed.data;

    if (
      result.size !== input.size ||
      result.familyId !== input.family.id ||
      result.familyKind !== input.family.kind
    ) {
      return failure(
        "protocol-error",
        `The benchmark harness returned a result for a different case at size ${input.size}`,
      );
    }

    if (result.status === "exception") {
      const type = result.error?.type ?? "PythonException";
      const message = result.error?.message ?? "The submitted code raised an exception";

      return failure("exception", `${type}: ${message}`);
    }

    if (result.samples.length !== input.request.repetitions) {
      return failure(
        "protocol-error",
        `Expected ${input.request.repetitions} samples at size ${input.size}, received ${result.samples.length}`,
      );
    }

    const samples: BenchmarkSample[] = result.samples.map((sample) => ({
      familyId: input.family.id,
      familyKind: input.family.kind,
      size: input.size,
      repetition: sample.repetition,
      durationNs: sample.durationNs,
      preparationNs: sample.preparationNs,
      timeUnit: "nanoseconds",
      inputHash: sample.inputHash,
    }));

    return { samples };
  } finally {
    await rm(workspace, { recursive: true, force: true }).catch(() => undefined);
  }
};
