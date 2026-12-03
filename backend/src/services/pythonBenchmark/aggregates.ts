import type { BenchmarkAggregate, BenchmarkSample } from "@shared";

const median = (sorted: number[]): number => {
  if (sorted.length === 0) {
    return 0;
  }

  const middle = Math.floor(sorted.length / 2);

  if (sorted.length % 2 === 1) {
    return sorted[middle] ?? 0;
  }

  return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
};

const standardDeviation = (values: number[], mean: number): number => {
  if (values.length === 0) {
    return 0;
  }

  const variance =
    values.reduce((total, value) => total + (value - mean) ** 2, 0) / values.length;

  return Math.sqrt(variance);
};

const groupKey = (sample: BenchmarkSample): string =>
  `${sample.familyId}\u0000${sample.familyKind}\u0000${sample.size}`;

const buildAggregate = (samples: BenchmarkSample[]): BenchmarkAggregate => {
  const first = samples[0];

  if (!first) {
    throw new Error("Cannot aggregate an empty sample group");
  }

  const durations = samples.map((sample) => sample.durationNs).sort((a, b) => a - b);
  const mean = durations.reduce((total, value) => total + value, 0) / durations.length;
  const deviation = standardDeviation(durations, mean);
  const hashes = new Set(samples.map((sample) => sample.inputHash));

  return {
    familyId: first.familyId,
    familyKind: first.familyKind,
    size: first.size,
    sampleCount: samples.length,
    medianNs: median(durations),
    meanNs: mean,
    minNs: durations[0] ?? 0,
    maxNs: durations[durations.length - 1] ?? 0,
    standardDeviationNs: deviation,
    coefficientOfVariation: mean === 0 ? 0 : deviation / mean,
    distinctInputCount: hashes.size,
    timeUnit: "nanoseconds",
  };
};

export const buildBenchmarkAggregates = (
  samples: BenchmarkSample[],
): BenchmarkAggregate[] => {
  const groups = new Map<string, BenchmarkSample[]>();

  for (const sample of samples) {
    const key = groupKey(sample);
    const group = groups.get(key);

    if (group) {
      group.push(sample);
    } else {
      groups.set(key, [sample]);
    }
  }

  return [...groups.values()]
    .map(buildAggregate)
    .sort(
      (left, right) =>
        left.familyId.localeCompare(right.familyId) || left.size - right.size,
    );
};
