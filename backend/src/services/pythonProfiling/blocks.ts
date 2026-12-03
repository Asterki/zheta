import type {
  PythonBlock,
  PythonBlockMap,
  PythonProfilingBlockMetric,
  PythonProfilingTotals,
} from "@shared";

import { buildPythonBlockTree } from "../pythonInstrumentation/blockTree";
import { HttpError } from "../../utils/httpError";
import type { RawLineMetric } from "./types";

export type ProfilingBlockAggregate = {
  blocks: PythonProfilingBlockMetric[];
  totals: PythonProfilingTotals;
};

const PROFILING_ERROR_PREFIX = "Python profiling protocol error";

const protocolError = (message: string): HttpError =>
  new HttpError(502, `${PROFILING_ERROR_PREFIX}: ${message}`);

const rangeSpan = (block: PythonBlock): number =>
  block.sourceRange.endLine - block.sourceRange.startLine;

const compareBlocks = (left: PythonBlock, right: PythonBlock): number =>
  left.depth - right.depth ||
  rangeSpan(right) - rangeSpan(left) ||
  right.blockId.localeCompare(left.blockId);

const findDeepestBlock = (blockMap: PythonBlockMap, line: number): PythonBlock => {
  let best: PythonBlock | undefined;

  for (const block of blockMap.blocks) {
    if (line < block.sourceRange.startLine || line > block.sourceRange.endLine) {
      continue;
    }

    if (!best || compareBlocks(block, best) > 0) {
      best = block;
    }
  }

  if (!best) {
    throw protocolError(`line ${line} is not covered by any block range`);
  }

  return best;
};

const readDirectValues = (
  blockMap: PythonBlockMap,
  lineMetrics: RawLineMetric[],
): {
  lineHits: Map<string, number>;
  selfTimeNs: Map<string, number>;
} => {
  const lineHits = new Map<string, number>();
  const selfTimeNs = new Map<string, number>();
  const seenLines = new Set<number>();

  for (const metric of lineMetrics) {
    if (metric.line > blockMap.sourceLineCount) {
      throw protocolError(
        `line ${metric.line} exceeds the source line count ${blockMap.sourceLineCount}`,
      );
    }

    if (seenLines.has(metric.line)) {
      throw protocolError(`duplicate metric for line ${metric.line}`);
    }

    seenLines.add(metric.line);
    const block = findDeepestBlock(blockMap, metric.line);

    lineHits.set(block.blockId, (lineHits.get(block.blockId) ?? 0) + metric.hits);
    selfTimeNs.set(
      block.blockId,
      (selfTimeNs.get(block.blockId) ?? 0) + metric.selfTimeNs,
    );
  }

  return { lineHits, selfTimeNs };
};

/**
 * Aggregates exclusive per-line values into blocks. Direct values are
 * non-overlapping and add up to the run total; inclusive values include
 * descendant blocks and overlap between ancestors, so only direct values are
 * used for totals.
 */
export const buildProfilingBlocks = (
  blockMap: PythonBlockMap,
  lineMetrics: RawLineMetric[],
): ProfilingBlockAggregate => {
  const tree = buildPythonBlockTree(blockMap, PROFILING_ERROR_PREFIX);
  const direct = readDirectValues(blockMap, lineMetrics);
  const inclusiveHits = new Map<string, number>();
  const inclusiveTimeNs = new Map<string, number>();

  for (let index = tree.order.length - 1; index >= 0; index -= 1) {
    const blockId = tree.order[index];

    if (blockId === undefined) {
      continue;
    }

    let hits = direct.lineHits.get(blockId) ?? 0;
    let timeNs = direct.selfTimeNs.get(blockId) ?? 0;

    for (const childId of tree.children.get(blockId) ?? []) {
      hits += inclusiveHits.get(childId) ?? 0;
      timeNs += inclusiveTimeNs.get(childId) ?? 0;
    }

    inclusiveHits.set(blockId, hits);
    inclusiveTimeNs.set(blockId, timeNs);
  }

  const blocks = blockMap.blocks.map(
    (block): PythonProfilingBlockMetric => ({
      blockId: block.blockId,
      lineHits: {
        direct: direct.lineHits.get(block.blockId) ?? 0,
        inclusive: inclusiveHits.get(block.blockId) ?? 0,
      },
      selfTimeNs: {
        direct: direct.selfTimeNs.get(block.blockId) ?? 0,
        inclusive: inclusiveTimeNs.get(block.blockId) ?? 0,
      },
      timeUnit: "nanoseconds",
    }),
  );

  const totals: PythonProfilingTotals = {
    lineHits: blocks.reduce((total, block) => total + block.lineHits.direct, 0),
    selfTimeNs: blocks.reduce((total, block) => total + block.selfTimeNs.direct, 0),
    timeUnit: "nanoseconds",
  };

  const expectedHits = lineMetrics.reduce((total, metric) => total + metric.hits, 0);
  const expectedTimeNs = lineMetrics.reduce(
    (total, metric) => total + metric.selfTimeNs,
    0,
  );

  if (totals.lineHits !== expectedHits || totals.selfTimeNs !== expectedTimeNs) {
    throw protocolError("block direct totals do not match the per-line metrics");
  }

  const root = blocks.find((block) => block.blockId === blockMap.rootBlockId);

  if (
    !root ||
    root.lineHits.inclusive !== totals.lineHits ||
    root.selfTimeNs.inclusive !== totals.selfTimeNs
  ) {
    throw protocolError("the root inclusive values do not match the direct totals");
  }

  return { blocks, totals };
};
