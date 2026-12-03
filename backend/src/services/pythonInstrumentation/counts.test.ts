import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PythonBlockMap } from "@shared";

import { HttpError } from "../../utils/httpError";
import { buildBlockCounts } from "./counts";

const range = (startLine: number, endLine = startLine) => ({
  startLine,
  startColumn: 0,
  endLine,
  endColumn: 0,
});

const blockMap: PythonBlockMap = {
  version: 1,
  sourceHash: "a".repeat(64),
  sourceLineCount: 20,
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
      sourceRange: range(1, 20),
      headerRange: range(1, 20),
    },
    {
      blockId: "outer",
      parentBlockId: "root",
      kind: "for",
      nodeType: "For",
      suiteField: "body",
      label: "for at line 3",
      depth: 1,
      isAsync: false,
      sourceRange: range(3, 5),
      headerRange: range(3, 5),
    },
    {
      blockId: "inner",
      parentBlockId: "outer",
      kind: "for",
      nodeType: "For",
      suiteField: "body",
      label: "for at line 4",
      depth: 2,
      isAsync: false,
      sourceRange: range(4, 5),
      headerRange: range(4, 5),
    },
  ],
  unsupportedConstructs: [],
};

describe("python instrumentation counts", () => {
  it("derives inclusive counts without duplicating totals", () => {
    const result = buildBlockCounts(blockMap, {
      blockIterations: { root: 1, outer: 5, inner: 10 },
      lineEvents: { root: 1, outer: 5, inner: 10 },
      lineEventsByLine: { "5": 1, "3": 5, "4": 10 },
    });
    const counts = new Map(result.blocks.map((block) => [block.blockId, block]));

    assert.deepEqual(result.totals, { lineEvents: 16, blockIterations: 16 });
    assert.deepEqual(counts.get("outer"), {
      blockId: "outer",
      lineEvents: { direct: 5, inclusive: 15 },
      blockIterations: { direct: 5, inclusive: 15 },
    });
    assert.deepEqual(counts.get("inner"), {
      blockId: "inner",
      lineEvents: { direct: 10, inclusive: 10 },
      blockIterations: { direct: 10, inclusive: 10 },
    });
    assert.deepEqual(counts.get("root"), {
      blockId: "root",
      lineEvents: { direct: 1, inclusive: 16 },
      blockIterations: { direct: 1, inclusive: 16 },
    });
    assert.deepEqual(result.lineEventsByLine, [
      { line: 3, count: 5 },
      { line: 4, count: 10 },
      { line: 5, count: 1 },
    ]);
  });

  it("returns zero counts when no direct counters are available", () => {
    const result = buildBlockCounts(blockMap);

    assert.deepEqual(result.totals, { lineEvents: 0, blockIterations: 0 });
    assert.ok(
      result.blocks.every(
        (block) =>
          block.lineEvents.direct === 0 &&
          block.lineEvents.inclusive === 0 &&
          block.blockIterations.direct === 0 &&
          block.blockIterations.inclusive === 0,
      ),
    );
  });

  it("rejects counters for unknown blocks", () => {
    assert.throws(
      () =>
        buildBlockCounts(blockMap, {
          blockIterations: { missing: 1 },
          lineEvents: {},
          lineEventsByLine: {},
        }),
      (error: unknown) => error instanceof HttpError && error.statusCode === 502,
    );
  });
});
