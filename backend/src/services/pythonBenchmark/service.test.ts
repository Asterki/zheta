import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  benchmarkExportSchema,
  benchmarkRequestSchema,
  type BenchmarkRequest,
  type BenchmarkSample,
} from "@shared";

import { createInferenceGate } from "../inference/inferenceGate";
import { HttpError } from "../../utils/httpError";
import { createBenchmarkEnvironment } from "./environment";
import { executePythonBenchmark, exportPythonBenchmark } from "./service";
import { createMemoryBenchmarkStore } from "./store";
import type {
  BenchmarkServiceDependencies,
  BenchmarkSizeInput,
  BenchmarkSizeRunner,
} from "./types";

const FIXED_NOW = new Date("2026-01-01T00:00:00.000Z");

const request = (overrides: Record<string, unknown> = {}): BenchmarkRequest =>
  benchmarkRequestSchema.parse({
    experimentId: "growth-experiment",
    problemId: "sorted-search",
    code: "def solve(values):\n    return len(values)\n",
    functionName: "solve",
    generator: { kind: "ascending-integers" },
    seed: 42,
    sizes: [10, 20],
    families: [{ id: "distinct", kind: "distinct" }],
    repetitions: 2,
    warmupRepetitions: 0,
    ...overrides,
  });

const sampleFor = (input: BenchmarkSizeInput): BenchmarkSample[] =>
  Array.from({ length: input.request.repetitions }, (_, repetition) => ({
    familyId: input.family.id,
    familyKind: input.family.kind,
    size: input.size,
    repetition,
    durationNs: 1_000 + input.size + repetition,
    preparationNs: 100,
    timeUnit: "nanoseconds",
    inputHash:
      input.family.kind === "repeated"
        ? `repeated-${input.size}`
        : `distinct-${input.size}-${repetition}`,
  }));

const context = {
  environment: createBenchmarkEnvironment("Python 3.14.5", FIXED_NOW),
  pythonBinary: "python",
};

const dependencies = (
  runner: BenchmarkSizeRunner,
  store = createMemoryBenchmarkStore(),
): BenchmarkServiceDependencies => ({
  store,
  gate: createInferenceGate(5_000),
  runner,
  prepareContext: async () => context,
  now: () => FIXED_NOW,
});

const successfulRunner: BenchmarkSizeRunner = async (input) => ({
  samples: sampleFor(input),
});

describe("benchmark collection", () => {
  it("preserves previous samples and records a truncation when a size exceeds a limit", async () => {
    const store = createMemoryBenchmarkStore();
    const calls: number[] = [];
    const runner: BenchmarkSizeRunner = async (input) => {
      calls.push(input.size);

      if (input.size === 40) {
        return {
          samples: [],
          failure: { reason: "timeout", message: "Size 40 exceeded its time limit" },
        };
      }

      return { samples: sampleFor(input) };
    };
    const deps = dependencies(runner, store);

    await executePythonBenchmark(request({ sizes: [10, 20] }), deps);

    const result = await executePythonBenchmark(
      request({ sizes: [10, 20, 30, 40, 80] }),
      deps,
    );

    assert.deepEqual(calls, [10, 20, 10, 20, 30, 40]);
    assert.equal(result.status, "truncated");
    assert.equal(result.truncations.length, 1);
    assert.equal(result.truncations[0]?.size, 40);
    assert.equal(result.truncations[0]?.reason, "timeout");
    assert.deepEqual(result.sizes, [10, 20, 30]);

    const sizeTen = result.aggregates.find(
      (aggregate) => aggregate.familyId === "distinct" && aggregate.size === 10,
    );
    const sizeThirty = result.aggregates.find(
      (aggregate) => aggregate.familyId === "distinct" && aggregate.size === 30,
    );

    assert.equal(sizeTen?.sampleCount, 4);
    assert.equal(sizeThirty?.sampleCount, 2);
    assert.equal(result.samples.some((sample) => sample.size === 80), false);
  });

  it("interrupts sizes above the configured input limit without dropping collected data", async () => {
    const store = createMemoryBenchmarkStore();
    const calls: number[] = [];
    const runner: BenchmarkSizeRunner = async (input) => {
      calls.push(input.size);
      return { samples: sampleFor(input) };
    };
    const deps = dependencies(runner, store);

    await executePythonBenchmark(request({ sizes: [10] }), deps);

    const result = await executePythonBenchmark(
      request({ sizes: [10, 1_000_001] }),
      deps,
    );

    assert.deepEqual(calls, [10, 10]);
    assert.equal(result.status, "truncated");
    assert.equal(result.truncations[0]?.reason, "size-limit");
    assert.equal(result.truncations[0]?.size, 1_000_001);
    assert.deepEqual(result.sizes, [10]);
    assert.equal(result.samples.length, 4);
  });

  it("exports an M03-compatible document with samples, aggregates, and metadata", async () => {
    const store = createMemoryBenchmarkStore();
    const deps = dependencies(successfulRunner, store);

    await executePythonBenchmark(request({ sizes: [10] }), deps);

    const exported = await exportPythonBenchmark(
      "growth-experiment",
      store,
      () => FIXED_NOW,
    );
    const parsed = benchmarkExportSchema.safeParse(exported);

    assert.equal(parsed.success, true);

    if (!parsed.success) {
      return;
    }

    assert.equal(parsed.data.format, "zheta.python-benchmark");
    assert.equal(parsed.data.version, 1);
    assert.equal(parsed.data.exportedAt, FIXED_NOW.toISOString());
    assert.equal(parsed.data.units.duration, "nanoseconds");
    assert.equal(parsed.data.environment.isolation.countInstrumentation, "disabled");
    assert.equal(parsed.data.samples.length, 2);
    assert.equal(parsed.data.aggregates.length, 1);
    assert.equal(parsed.data.aggregates[0]?.medianNs, 1_010.5);
  });

  it("rejects a different configuration for the same experiment", async () => {
    const store = createMemoryBenchmarkStore();
    const deps = dependencies(successfulRunner, store);

    await executePythonBenchmark(request(), deps);

    await assert.rejects(
      executePythonBenchmark(request({ seed: 99 }), deps),
      (error: unknown) => {
        assert.ok(error instanceof HttpError);
        assert.equal(error.statusCode, 409);
        return true;
      },
    );
  });
});
