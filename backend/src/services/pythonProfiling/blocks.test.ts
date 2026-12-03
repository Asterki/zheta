import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PythonBlockMap } from "@shared";

import { HttpError } from "../../utils/httpError";
import { buildProfilingBlocks } from "./blocks";

const range = (startLine: number, endLine = startLine) => ({
  startLine,
  startColumn: 0,
  endLine,
  endColumn: 0,
});

const blockMap: PythonBlockMap = {
  version: 1,
  sourceHash: "b".repeat(64),
  sourceLineCount: 10,
  rootBlockId: "root",
  blocks: [
    {
      blockId: "root",
      parentBlockId: null,
      kind: "module",
      nodeType: "Module",
      suiteField: "body",
      label: "module",
      depth: 0,
      isAsync: false,
      sourceRange: range(1, 10),
      headerRange: range(1, 10),
    },
    {
      blockId: "function",
      parentBlockId: "root",
      kind: "function",
      nodeType: "FunctionDef",
      suiteField: "body",
      label: "function hot",
      depth: 1,
      isAsync: false,
      sourceRange: range(2, 9),
      headerRange: range(1, 9),
    },
    {
      blockId: "outer",
      parentBlockId: "function",
      kind: "for",
      nodeType: "For",
      suiteField: "body",
      label: "for at line 3",
      depth: 2,
      isAsync: false,
      sourceRange: range(4, 8),
      headerRange: range(3, 8),
    },
    {
      blockId: "inner",
      parentBlockId: "outer",
      kind: "for",
      nodeType: "For",
      suiteField: "body",
      label: "for at line 4",
      depth: 3,
      isAsync: false,
      sourceRange: range(5, 7),
      headerRange: range(4, 7),
    },
  ],
  unsupportedConstructs: [],
};

describe("python profiling block aggregation", () => {
  it("aggregates exclusive line values without double-counting nested blocks", () => {
    const result = buildProfilingBlocks(blockMap, [
      { line: 1, hits: 1, selfTimeNs: 100 },
      { line: 2, hits: 1, selfTimeNs: 200 },
      { line: 3, hits: 5, selfTimeNs: 500 },
      { line: 4, hits: 15, selfTimeNs: 1_500 },
      { line: 5, hits: 10, selfTimeNs: 2_000 },
      { line: 6, hits: 1, selfTimeNs: 50 },
    ]);
    const blocks = new Map(result.blocks.map((block) => [block.blockId, block]));

    assert.deepEqual(blocks.get("root"), {
      blockId: "root",
      lineHits: { direct: 1, inclusive: 33 },
      selfTimeNs: { direct: 100, inclusive: 4_350 },
      timeUnit: "nanoseconds",
    });
    assert.deepEqual(blocks.get("function"), {
      blockId: "function",
      lineHits: { direct: 6, inclusive: 32 },
      selfTimeNs: { direct: 700, inclusive: 4_250 },
      timeUnit: "nanoseconds",
    });
    assert.deepEqual(blocks.get("outer"), {
      blockId: "outer",
      lineHits: { direct: 15, inclusive: 26 },
      selfTimeNs: { direct: 1_500, inclusive: 3_550 },
      timeUnit: "nanoseconds",
    });
    assert.deepEqual(blocks.get("inner"), {
      blockId: "inner",
      lineHits: { direct: 11, inclusive: 11 },
      selfTimeNs: { direct: 2_050, inclusive: 2_050 },
      timeUnit: "nanoseconds",
    });

    assert.deepEqual(result.totals, {
      lineHits: 33,
      selfTimeNs: 4_350,
      timeUnit: "nanoseconds",
    });

    const inclusiveHits = result.blocks.reduce(
      (total, block) => total + block.lineHits.inclusive,
      0,
    );

    assert.ok(inclusiveHits > result.totals.lineHits);
  });

  it("maps compound headers to the parent block and suite lines to the deepest block", () => {
    const result = buildProfilingBlocks(blockMap, [
      { line: 3, hits: 1, selfTimeNs: 100 },
      { line: 4, hits: 1, selfTimeNs: 200 },
      { line: 5, hits: 1, selfTimeNs: 300 },
    ]);
    const blocks = new Map(result.blocks.map((block) => [block.blockId, block]));

    assert.equal(blocks.get("function")?.lineHits.direct, 1);
    assert.equal(blocks.get("outer")?.lineHits.direct, 1);
    assert.equal(blocks.get("inner")?.lineHits.direct, 1);
    assert.equal(blocks.get("root")?.lineHits.direct, 0);
  });

  it("rejects duplicate or out-of-range line metrics", () => {
    assert.throws(
      () =>
        buildProfilingBlocks(blockMap, [
          { line: 2, hits: 1, selfTimeNs: 10 },
          { line: 2, hits: 1, selfTimeNs: 10 },
        ]),
      (error: unknown) => error instanceof HttpError && error.statusCode === 502,
    );

    assert.throws(
      () => buildProfilingBlocks(blockMap, [{ line: 99, hits: 1, selfTimeNs: 10 }]),
      (error: unknown) => error instanceof HttpError && error.statusCode === 502,
    );
  });
});
