import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import type { PythonRunLimits, PythonRunRequest, PythonTestCase } from "@shared";

import { createRealRunner } from "../pythonRunner/realRunner";
import { createRealInstrumentationRunner } from "./service";

const pythonBinary =
  process.env.PYTHON_RUNNER_PYTHON_BIN?.trim() ||
  (process.platform === "win32" ? "python" : "python3");
const probe = spawnSync(pythonBinary, ["--version"], { encoding: "utf8", timeout: 5000 });
const isPythonAvailable = probe.status === 0;

const runner = createRealInstrumentationRunner();
const baselineRunner = createRealRunner();

const run = (
  code: string,
  functionName: string,
  tests: PythonTestCase[],
  limits?: PythonRunLimits,
): ReturnType<typeof runner> =>
  runner({
    code,
    functionName,
    tests,
    ...(limits ? { limits } : {}),
  } satisfies PythonRunRequest);

describe(
  "python block instrumentation",
  { skip: isPythonAvailable ? false : `Python binary "${pythonBinary}" is not available` },
  () => {
    it("counts triangular nested loop iterations", { timeout: 20_000 }, async () => {
      const data = await run(
        [
          "def triangular(n):",
          "    total = 0",
          "    for i in range(n):",
          "        for j in range(i):",
          "            total += 1",
          "    return total",
          "",
        ].join("\n"),
        "triangular",
        [{ name: "five", args: [5], expectedOutput: 10 }],
        { timeoutMs: 5000 },
      );

      assert.equal(data.results[0]?.status, "passed");
      assert.equal(data.results[0]?.actualOutput, 10);
      assert.ok(data.blockMap);

      const blockMap = data.blockMap;
      const caseData = data.cases[0];

      assert.ok(caseData);

      const forBlocks = blockMap.blocks
        .filter((block) => block.kind === "for")
        .sort((left, right) => left.depth - right.depth);
      const outer = forBlocks[0];
      const inner = forBlocks[1];

      assert.ok(outer);
      assert.ok(inner);

      const counts = new Map(caseData.blocks.map((block) => [block.blockId, block]));
      const outerCounts = counts.get(outer.blockId);
      const innerCounts = counts.get(inner.blockId);
      const rootCounts = counts.get(blockMap.rootBlockId);

      assert.ok(outerCounts);
      assert.ok(innerCounts);
      assert.ok(rootCounts);

      assert.equal(outerCounts.blockIterations.direct, 5);
      assert.equal(innerCounts.blockIterations.direct, 10);
      assert.equal(innerCounts.blockIterations.inclusive, 10);
      assert.equal(outerCounts.blockIterations.inclusive, 15);
      assert.equal(caseData.totals.blockIterations, 17);
      assert.equal(caseData.totals.lineEvents, 19);

      const directLineSum = caseData.blocks.reduce(
        (total, block) => total + block.lineEvents.direct,
        0,
      );
      const inclusiveBlockSum = caseData.blocks.reduce(
        (total, block) => total + block.blockIterations.inclusive,
        0,
      );

      assert.equal(directLineSum, caseData.totals.lineEvents);
      assert.equal(rootCounts.lineEvents.inclusive, caseData.totals.lineEvents);
      assert.equal(rootCounts.blockIterations.inclusive, caseData.totals.blockIterations);
      assert.ok(inclusiveBlockSum > caseData.totals.blockIterations);
    });

    it("preserves results for supported examples", { timeout: 30_000 }, async () => {
      const examples: PythonRunRequest[] = [
        {
          code: "def add(a, b):\n    return a + b\n",
          functionName: "add",
          tests: [
            { args: [2, 3], expectedOutput: 5 },
            { args: [-2, 3], expectedOutput: 1 },
          ],
        },
        {
          code: [
            "def sign(value):",
            "    if value > 0: return 1",
            "    return 0",
            "",
          ].join("\n"),
          functionName: "sign",
          tests: [
            { args: [4], expectedOutput: 1 },
            { args: [-4], expectedOutput: 0 },
          ],
        },
        {
          code: [
            "def describe():",
            '    """kept docstring"""',
            "    return describe.__doc__",
            "",
          ].join("\n"),
          functionName: "describe",
          tests: [{ args: [], expectedOutput: "kept docstring" }],
        },
        {
          code: [
            "def sum_positive(values):",
            "    total = 0",
            "    for value in values:",
            "        if value > 0:",
            "            total += value",
            "    return total",
            "",
          ].join("\n"),
          functionName: "sum_positive",
          tests: [
            { args: [[]], expectedOutput: 0 },
            { args: [[1, -2, 3]], expectedOutput: 4 },
          ],
        },
        {
          code: [
            "counter = 0",
            "",
            "def bump(amount):",
            "    global counter",
            "    counter += amount",
            "    return counter",
            "",
          ].join("\n"),
          functionName: "bump",
          tests: [
            { args: [2], expectedOutput: 2 },
            { args: [5], expectedOutput: 5 },
          ],
        },
        {
          code: [
            "class Accumulator:",
            "    def __init__(self):",
            "        self.total = 0",
            "",
            "    def add(self, value):",
            "        self.total += value",
            "        return self.total",
            "",
            "def accumulate(values):",
            "    accumulator = Accumulator()",
            "    for value in values:",
            "        try:",
            "            accumulator.add(value)",
            "        except ValueError:",
            "            pass",
            "        finally:",
            "            pass",
            "    return accumulator.total",
            "",
          ].join("\n"),
          functionName: "accumulate",
          tests: [{ args: [[1, 2, 3]], expectedOutput: 6 }],
        },
      ];

      for (const example of examples) {
        const [baseline, instrumented] = await Promise.all([
          baselineRunner(example),
          runner(example),
        ]);

        assert.deepEqual(
          instrumented.results.map((result) => ({
            status: result.status,
            actualOutput: result.actualOutput,
          })),
          baseline.results.map((result) => ({
            status: result.status,
            actualOutput: result.actualOutput,
          })),
        );
      }
    });

    it("reports unsupported constructs without changing results", { timeout: 20_000 }, async () => {
      const data = await run(
        [
          "def double(values):",
          "    return [value * 2 for value in values]",
          "",
        ].join("\n"),
        "double",
        [{ args: [[1, 2, 3]], expectedOutput: [2, 4, 6] }],
      );

      assert.equal(data.results[0]?.status, "passed");
      assert.deepEqual(data.results[0]?.actualOutput, [2, 4, 6]);
      assert.ok(data.blockMap);
      assert.ok(
        data.blockMap.unsupportedConstructs.some((message) =>
          message.includes("comprehension"),
        ),
      );
    });
  },
);
