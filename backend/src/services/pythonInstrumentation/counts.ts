import type {
  PythonBlockCount,
  PythonBlockMap,
  PythonInstrumentationTotals,
  PythonLineEventCount,
} from "@shared";

import { HttpError } from "../../utils/httpError";
import type { InstrumentationCounts } from "./types";

export type BlockCountResult = {
  blocks: PythonBlockCount[];
  totals: PythonInstrumentationTotals;
  lineEventsByLine: PythonLineEventCount[];
};

const protocolError = (message: string): HttpError =>
  new HttpError(502, `Python instrumentation protocol error: ${message}`);

const buildChildren = (blockMap: PythonBlockMap): Map<string, string[]> => {
  const blocksById = new Map(blockMap.blocks.map((block) => [block.blockId, block]));

  if (blocksById.size !== blockMap.blocks.length) {
    throw protocolError("duplicate block identifiers");
  }

  const root = blocksById.get(blockMap.rootBlockId);

  if (!root) {
    throw protocolError("the root block is missing");
  }

  if (root.parentBlockId !== null || root.depth !== 0) {
    throw protocolError("the root block must be a depth-zero root");
  }

  const roots = blockMap.blocks.filter((block) => block.parentBlockId === null);

  if (roots.length !== 1) {
    throw protocolError("the block map must contain exactly one root");
  }

  const children = new Map<string, string[]>(
    blockMap.blocks.map((block) => [block.blockId, []]),
  );

  for (const block of blockMap.blocks) {
    if (block.parentBlockId === null) {
      continue;
    }

    const parent = blocksById.get(block.parentBlockId);

    if (!parent) {
      throw protocolError(`block "${block.blockId}" references a missing parent`);
    }

    if (block.depth !== parent.depth + 1) {
      throw protocolError(`block "${block.blockId}" has an inconsistent depth`);
    }

    children.get(parent.blockId)?.push(block.blockId);
  }

  return children;
};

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
  const children = buildChildren(blockMap);
  const direct = readDirectCounts(blockMap, counts);
  const order: string[] = [];
  const visited = new Set<string>();
  const pending = [blockMap.rootBlockId];

  while (pending.length > 0) {
    const blockId = pending.pop();

    if (blockId === undefined || visited.has(blockId)) {
      continue;
    }

    visited.add(blockId);
    order.push(blockId);

    for (const childId of children.get(blockId) ?? []) {
      pending.push(childId);
    }
  }

  if (visited.size !== blockMap.blocks.length) {
    throw protocolError("the block map contains unreachable blocks or a cycle");
  }

  const inclusiveLineEvents = new Map<string, number>();
  const inclusiveBlockIterations = new Map<string, number>();

  for (let index = order.length - 1; index >= 0; index -= 1) {
    const blockId = order[index];

    if (blockId === undefined) {
      continue;
    }

    let inclusiveLines = direct.lineEvents.get(blockId) ?? 0;
    let inclusiveIterations = direct.blockIterations.get(blockId) ?? 0;

    for (const childId of children.get(blockId) ?? []) {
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
