import type { PythonBlock, PythonBlockMap } from "@shared";

import { HttpError } from "../../utils/httpError";

export type PythonBlockTree = {
  blocksById: Map<string, PythonBlock>;
  children: Map<string, string[]>;
  order: string[];
};

export const createBlockProtocolError = (message: string): HttpError =>
  new HttpError(502, `Python instrumentation protocol error: ${message}`);

/**
 * Validates the lexical block tree and returns a deterministic traversal order.
 * Child order matches the order of `blockMap.blocks` so aggregation is stable.
 */
export const buildPythonBlockTree = (
  blockMap: PythonBlockMap,
  errorPrefix = "Python instrumentation protocol error",
): PythonBlockTree => {
  const protocolError = (message: string): HttpError =>
    new HttpError(502, `${errorPrefix}: ${message}`);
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

  return { blocksById, children, order };
};
