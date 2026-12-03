import type {
  PythonBlockCount,
  PythonBlockMap,
  PythonInstrumentationTotals,
  PythonLineEventCount,
} from "@shared";

import { buildPythonBlockTree, createBlockProtocolError } from "./blockTree";
import type { InstrumentationCounts } from "./types";

export type BlockCountResult = {
  blocks: PythonBlockCount[];
  totals: PythonInstrumentationTotals;
  lineEventsByLine: PythonLineEventCount[];
};

const protocolError = createBlockProtocolError;

const readDirectCounts = (
  blockMap: PythonBlockMap,
  counts: InstrumentationCounts | undefined,
): {
  lineEvents: Map<string, number>;
  blockIterations: Map<string, number>;
} => {
  const blockIds = new Set(blockMap.blocks.map((block) => block.blockId));
  const lineEvents = new Map<string, number>();
  const blockIterations = new Map<string, number>();

  for (const blockId of Object.keys(counts?.lineEvents ?? {})) {
    if (!blockIds.has(blockId)) {
      throw protocolError(`unknown line-event block "${blockId}"`);
    }
  }

  for (const blockId of Object.keys(counts?.blockIterations ?? {})) {
    if (!blockIds.has(blockId)) {
      throw protocolError(`unknown block-iteration block "${blockId}"`);
    }
  }

  for (const block of blockMap.blocks) {
    lineEvents.set(block.blockId, counts?.lineEvents[block.blockId] ?? 0);
    blockIterations.set(block.blockId, counts?.blockIterations[block.blockId] ?? 0);
  }

  return { lineEvents, blockIterations };
};

const readLineEventsByLine = (
  counts: InstrumentationCounts | undefined,
  sourceLineCount: number,
): PythonLineEventCount[] => {
  const entries: PythonLineEventCount[] = [];

  for (const [key, count] of Object.entries(counts?.lineEventsByLine ?? {})) {
    const line = Number(key);

    if (!Number.isInteger(line) || line <= 0 || line > sourceLineCount) {
      throw protocolError(`invalid source line "${key}" in line-event counts`);
    }

    if (count > 0) {
      entries.push({ line, count });
    }
  }

  return entries.sort((left, right) => left.line - right.line);
};

/**
 * Converts the direct counters emitted by the Python harness into per-block
 * direct/inclusive counts. Inclusive values are derived here so the total can
 * always be computed from direct counts without double-counting nested blocks.
 */
export const buildBlockCounts = (
  blockMap: PythonBlockMap,
  counts?: InstrumentationCounts,
): BlockCountResult => {
  const tree = buildPythonBlockTree(blockMap);
  const direct = readDirectCounts(blockMap, counts);
  const inclusiveLineEvents = new Map<string, number>();
  const inclusiveBlockIterations = new Map<string, number>();

  for (let index = tree.order.length - 1; index >= 0; index -= 1) {
    const blockId = tree.order[index];

    if (blockId === undefined) {
      continue;
    }

    let inclusiveLines = direct.lineEvents.get(blockId) ?? 0;
    let inclusiveIterations = direct.blockIterations.get(blockId) ?? 0;

    for (const childId of tree.children.get(blockId) ?? []) {
      inclusiveLines += inclusiveLineEvents.get(childId) ?? 0;
      inclusiveIterations += inclusiveBlockIterations.get(childId) ?? 0;
    }

    inclusiveLineEvents.set(blockId, inclusiveLines);
    inclusiveBlockIterations.set(blockId, inclusiveIterations);
  }

  const blocks = blockMap.blocks.map((block): PythonBlockCount => ({
    blockId: block.blockId,
    lineEvents: {
      direct: direct.lineEvents.get(block.blockId) ?? 0,
      inclusive: inclusiveLineEvents.get(block.blockId) ?? 0,
    },
    blockIterations: {
      direct: direct.blockIterations.get(block.blockId) ?? 0,
      inclusive: inclusiveBlockIterations.get(block.blockId) ?? 0,
    },
  }));

  const totals: PythonInstrumentationTotals = {
    lineEvents: blocks.reduce((total, block) => total + block.lineEvents.direct, 0),
    blockIterations: blocks.reduce(
      (total, block) => total + block.blockIterations.direct,
      0,
    ),
  };

  if (
    inclusiveLineEvents.get(blockMap.rootBlockId) !== totals.lineEvents ||
    inclusiveBlockIterations.get(blockMap.rootBlockId) !== totals.blockIterations
  ) {
    throw protocolError("the root inclusive counts do not match the direct totals");
  }

  const lineEventsByLine = readLineEventsByLine(counts, blockMap.sourceLineCount);
  const lineEventsByLineTotal = lineEventsByLine.reduce(
    (total, entry) => total + entry.count,
    0,
  );

  if (lineEventsByLineTotal !== totals.lineEvents) {
    throw protocolError("per-line counts do not match the line-event total");
  }

  return {
    blocks,
    totals,
    lineEventsByLine,
  };
};
