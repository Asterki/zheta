import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { benchmarkRequestSchema, type BenchmarkRequest } from "@shared";

import { defaultBenchmarkDependencies } from "./defaults";
import { executePythonBenchmark } from "./service";
import { createMemoryBenchmarkStore } from "./store";

const pythonBinary =
  process.env.PYTHON_RUNNER_PYTHON_BIN?.trim() ||
  (process.platform === "win32" ? "python" : "python3");
const probe = spawnSync(pythonBinary, ["--version"], { encoding: "utf8", timeout: 5000 });
const isPythonAvailable = probe.status === 0;

const request = (overrides: Record<string, unknown> = {}): BenchmarkRequest =>
  benchmarkRequestSchema.parse({
    experimentId: "real-growth-experiment",
    problemId: "array-size",
    code: "def solve(values):\n    return len(values)\n",
    functionName: "solve",
    generator: { kind: "random-integers" },
    seed: 7,
    sizes: [100],
    families: [{ id: "repeated", kind: "repeated" }],
    repetitions: 2,
    warmupRepetitions: 0,
    limits: { timeoutMs: 10_000 },
    ...overrides,
  });

const run = (
  input: BenchmarkRequest,
): ReturnType<typeof executePythonBenchmark> =>
  executePythonBenchmark(input, {
    ...defaultBenchmarkDependencies,
    store: createMemoryBenchmarkStore(),
  });

describe(
  "real Python benchmark execution",
  { skip: isPythonAvailable ? false : `Python binary "${pythonBinary}" is not available` },
  () => {
    it("runs uninstrumented code and keeps preparation and copies outside the timer", {
      timeout: 30_000,
    }, async () => {
      const data = await run(
        request({
          sizes: [50_000],
          families: [{ id: "repeated", kind: "repeated" }],
          repetitions: 3,
        }),
      );

      assert.equal(data.status, "completed");
      assert.equal(data.truncations.length, 0);
      assert.equal(data.samples.length, 3);
      assert.equal(data.environment.isolation.countInstrumentation, "disabled");
      assert.equal(data.environment.isolation.inputPreparationTimed, false);

      for (const sample of data.samples) {
        assert.ok(sample.preparationNs > 0);
        assert.ok(sample.durationNs < sample.preparationNs);
      }
    });

    it("delivers fresh equivalent inputs and separates repeated from distinct families", {
      timeout: 30_000,
    }, async () => {
      const data = await run(
        request({
          experimentId: "real-mutation-experiment",
          problemId: "mutating-solution",
          code: [
            "def mutate(values):",
            "    if len(values) != 200:",
            "        raise AssertionError(len(values))",
            "    values.append(values[0])",
            "    values.reverse()",
            "    return len(values)",
            "",
          ].join("\n"),
          functionName: "mutate",
          generator: { kind: "shuffled-integers" },
          sizes: [200],
          families: [
            { id: "distinct", kind: "distinct" },
            { id: "repeated", kind: "repeated" },
          ],
          repetitions: 4,
          warmupRepetitions: 1,
        }),
      );

      assert.equal(data.status, "completed");
      assert.equal(data.truncations.length, 0);
      assert.equal(data.samples.length, 8);

      const repeated = data.samples.filter((sample) => sample.familyKind === "repeated");
      const distinct = data.samples.filter((sample) => sample.familyKind === "distinct");

      assert.equal(new Set(repeated.map((sample) => sample.inputHash)).size, 1);
      assert.equal(new Set(distinct.map((sample) => sample.inputHash)).size, 4);

      const repeatedAggregate = data.aggregates.find(
        (aggregate) => aggregate.familyKind === "repeated",
      );
      const distinctAggregate = data.aggregates.find(
        (aggregate) => aggregate.familyKind === "distinct",
      );

      assert.equal(repeatedAggregate?.distinctInputCount, 1);
      assert.equal(distinctAggregate?.distinctInputCount, 4);
    });

    it("interrupts an oversized runtime and keeps samples collected before it", {
      timeout: 30_000,
    }, async () => {
      const data = await run(
        request({
          experimentId: "real-truncation-experiment",
          problemId: "slow-solution",
          code: [
            "def solve(values):",
            "    if len(values) > 50:",
            "        while True:",
            "            pass",
            "    return len(values)",
            "",
          ].join("\n"),
          generator: { kind: "ascending-integers" },
          sizes: [10, 100],
          repetitions: 1,
          warmupRepetitions: 0,
          limits: { timeoutMs: 1_000 },
        }),
      );

      assert.equal(data.status, "truncated");
      assert.equal(data.samples.length, 1);
      assert.equal(data.samples[0]?.size, 10);
      assert.deepEqual(data.sizes, [10]);
      assert.equal(data.truncations.length, 1);
      assert.equal(data.truncations[0]?.size, 100);
      assert.equal(data.truncations[0]?.reason, "timeout");
    });
  },
);
