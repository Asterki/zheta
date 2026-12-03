import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createInferenceGate } from "./inferenceGate";

describe("inference exclusion gate", () => {
  it("serializes benchmark and inference work", async () => {
    const gate = createInferenceGate(5_000);
    let active = 0;
    let maximumActive = 0;
    let markStarted!: () => void;
    let releaseFirst!: () => void;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const holdFirst = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const first = gate.runExclusive(async () => {
      active += 1;
      maximumActive = Math.max(maximumActive, active);
      markStarted();
      await holdFirst;
      active -= 1;
      return "first";
    });
    const second = gate.runExclusive(async () => {
      active += 1;
      maximumActive = Math.max(maximumActive, active);
      active -= 1;
      return "second";
    });

    await started;
    await Promise.resolve();
    assert.equal(active, 1);

    releaseFirst();
    const results = await Promise.all([first, second]);

    assert.deepEqual(results, ["first", "second"]);
    assert.equal(maximumActive, 1);
  });
});
