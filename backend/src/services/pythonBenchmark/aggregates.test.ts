import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { BenchmarkSample } from "@shared";

import { buildBenchmarkAggregates } from "./aggregates";

const sample = (
  overrides: Partial<BenchmarkSample> & Pick<BenchmarkSample, "durationNs">,
): BenchmarkSample => ({
  familyId: "distinct",
  familyKind: "distinct",
  size: 10,
  repetition: 0,
  preparationNs: 100,
  timeUnit: "nanoseconds",
  inputHash: "hash",
  ...overrides,
});

describe("benchmark aggregates", () => {
  it("reports median, variability, and distinct input counts per family and size", () => {
    const aggregates = buildBenchmarkAggregates([
      sample({ durationNs: 100, repetition: 0, inputHash: "a" }),
      sample({ durationNs: 300, repetition: 1, inputHash: "b" }),
      sample({ durationNs: 200, repetition: 2, inputHash: "c" }),
      sample({
        familyId: "repeated",
        familyKind: "repeated",
        durationNs: 500,
        repetition: 0,
        inputHash: "same",
      }),
      sample({
        familyId: "repeated",
        familyKind: "repeated",
        durationNs: 500,
        repetition: 1,
        inputHash: "same",
      }),
    ]);

    assert.equal(aggregates.length, 2);

    const distinct = aggregates.find((entry) => entry.familyId === "distinct");
    const repeated = aggregates.find((entry) => entry.familyId === "repeated");

    assert.ok(distinct);
    assert.equal(distinct.sampleCount, 3);
    assert.equal(distinct.medianNs, 200);
    assert.equal(distinct.meanNs, 200);
    assert.equal(distinct.minNs, 100);
    assert.equal(distinct.maxNs, 300);
    assert.ok(distinct.standardDeviationNs > 0);
    assert.ok(distinct.coefficientOfVariation > 0);
    assert.equal(distinct.distinctInputCount, 3);

    assert.ok(repeated);
    assert.equal(repeated.sampleCount, 2);
    assert.equal(repeated.medianNs, 500);
    assert.equal(repeated.standardDeviationNs, 0);
    assert.equal(repeated.coefficientOfVariation, 0);
    assert.equal(repeated.distinctInputCount, 1);
  });

  it("keeps separate groups for increasing sizes", () => {
    const aggregates = buildBenchmarkAggregates([
      sample({ durationNs: 10, size: 100, inputHash: "a" }),
      sample({ durationNs: 20, size: 200, inputHash: "b" }),
    ]);

    assert.deepEqual(
      aggregates.map((entry) => entry.size),
      [100, 200],
    );
  });
});
