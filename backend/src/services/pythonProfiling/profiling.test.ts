import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import type { PythonRunRequest } from "@shared";

import { createRealProfilingRunner } from "./service";

const pythonBinary =
  process.env.PYTHON_RUNNER_PYTHON_BIN?.trim() ||
  (process.platform === "win32" ? "python" : "python3");
const probe = spawnSync(pythonBinary, ["--version"], { encoding: "utf8", timeout: 5000 });
const isPythonAvailable = probe.status === 0;

const runner = createRealProfilingRunner();

const run = (request: PythonRunRequest): ReturnType<typeof runner> => runner(request);

describe(
  "python profiling and traced memory",
  { skip: isPythonAvailable ? false : `Python binary "${pythonBinary}" is not available` },
  () => {
    it("reports a known line hotspot with explicit units and non-overlapping totals", {
      timeout: 30_000,
    }, async () => {
      const data = await run({
        code: [
          "def triangular(n):",
          "    total = 0",
          "    for i in range(n):",
          "        for j in range(i):",
          "            total += 1",
          "    return total",
          "",
        ].join("\n"),
        functionName: "triangular",
        tests: [{ name: "thirty", args: [30], expectedOutput: 435 }],
        limits: { timeoutMs: 10_000 },
      });

      assert.equal(data.mode, "real");
      assert.equal(data.results[0]?.status, "passed");
      assert.equal(data.results[0]?.actualOutput, 435);
      assert.ok(data.blockMap);

      const caseData = data.cases[0];

      assert.ok(caseData);
      assert.equal(caseData.profiling.status, "measured");
      assert.equal(caseData.baseline.timeUnit, "nanoseconds");
      assert.ok(caseData.baseline.durationNs > 0);

      const lineMetrics = new Map(
        caseData.profiling.lineMetrics.map((metric) => [metric.line, metric]),
      );
      const innerHeader = lineMetrics.get(4);
      const innerBody = lineMetrics.get(5);

      assert.ok(innerHeader);
      assert.ok(innerBody);
      assert.equal(innerHeader.hits, 465);
      assert.equal(innerBody.hits, 435);
      assert.equal(innerHeader.timeUnit, "nanoseconds");
      assert.equal(innerBody.timeUnit, "nanoseconds");
      assert.ok(innerHeader.selfTimeNs > 0);
      assert.ok(innerBody.selfTimeNs > 0);

      const hottestLine = caseData.profiling.lineMetrics.reduce((best, metric) =>
        metric.hits > best.hits ? metric : best,
      );

      assert.equal(hottestLine.line, 4);

      const lineHitSum = caseData.profiling.lineMetrics.reduce(
        (total, metric) => total + metric.hits,
        0,
      );
      const lineTimeSum = caseData.profiling.lineMetrics.reduce(
        (total, metric) => total + metric.selfTimeNs,
        0,
      );

      assert.equal(caseData.profiling.totals.lineHits, lineHitSum);
      assert.equal(caseData.profiling.totals.selfTimeNs, lineTimeSum);
      assert.ok(caseData.profiling.totals.selfTimeNs <= caseData.profiling.durationNs);

      const directHitSum = caseData.profiling.blocks.reduce(
        (total, block) => total + block.lineHits.direct,
        0,
      );
      const inclusiveHitSum = caseData.profiling.blocks.reduce(
        (total, block) => total + block.lineHits.inclusive,
        0,
      );
      const root = caseData.profiling.blocks.find(
        (block) => block.blockId === data.blockMap?.rootBlockId,
      );

      assert.equal(directHitSum, caseData.profiling.totals.lineHits);
      assert.ok(inclusiveHitSum > caseData.profiling.totals.lineHits);
      assert.equal(root?.lineHits.inclusive, caseData.profiling.totals.lineHits);
      assert.equal(root?.selfTimeNs.inclusive, caseData.profiling.totals.selfTimeNs);

      assert.equal(caseData.memory.status, "measured");
      assert.equal(caseData.memory.unit, "bytes");
      assert.equal(data.memoryScope.isProcessTotal, false);
      assert.equal(data.units.lineTime, "nanoseconds");
      assert.equal(data.units.tracedMemory, "bytes");
      assert.equal(data.runs.baseline.tracing, false);
      assert.equal(data.runs.profiling.tracing, true);
      assert.equal(data.runs.memory.tracing, false);
      assert.equal(data.runs.baseline.isolatedProcess, true);
      assert.equal(data.runs.profiling.isolatedProcess, true);
      assert.equal(data.runs.memory.isolatedProcess, true);
    });

    it("measures peak traced memory separately from process memory", {
      timeout: 30_000,
    }, async () => {
      const data = await run({
        code: [
          "def allocate(n):",
          "    values = [0] * n",
          "    return len(values)",
          "",
        ].join("\n"),
        functionName: "allocate",
        tests: [{ name: "large list", args: [50_000], expectedOutput: 50_000 }],
        limits: { timeoutMs: 10_000 },
      });

      assert.equal(data.results[0]?.status, "passed");

      const caseData = data.cases[0];

      assert.ok(caseData);
      assert.equal(caseData.profiling.status, "measured");
      assert.equal(caseData.memory.status, "measured");
      assert.equal(caseData.memory.unit, "bytes");
      assert.ok(caseData.memory.peakTracedBytes > 100_000);
      assert.ok(caseData.memory.peakTracedBytes >= caseData.memory.currentTracedBytes);
      assert.equal(data.memoryScope.tool, "tracemalloc");
      assert.equal(data.memoryScope.isProcessTotal, false);
      assert.ok(data.limitations.length > 0);
    });
  },
);
