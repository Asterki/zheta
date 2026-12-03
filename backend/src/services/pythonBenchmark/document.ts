import { isDeepStrictEqual } from "node:util";
import {
  BENCHMARK_FORMAT,
  BENCHMARK_VERSION,
  type BenchmarkConfig,
  type BenchmarkData,
  type BenchmarkEnvironment,
  type BenchmarkFamily,
  type BenchmarkRequest,
  type BenchmarkSample,
  type BenchmarkTruncation,
  type BenchmarkTruncationReason,
} from "@shared";

import { HttpError } from "../../utils/httpError";
import { buildBenchmarkAggregates } from "./aggregates";
import { resolveBenchmarkLimits } from "./limits";

export const toConfig = (request: BenchmarkRequest): BenchmarkConfig => ({
  functionName: request.functionName,
  generator: request.generator,
  seed: request.seed,
  families: request.families,
  repetitions: request.repetitions,
  warmupRepetitions: request.warmupRepetitions,
});

export const assertCompatible = (
  existing: BenchmarkData,
  request: BenchmarkRequest,
  sourceHash: string,
): void => {
  const isCompatible =
    existing.problemId === request.problemId &&
    existing.sourceHash === sourceHash &&
    isDeepStrictEqual(existing.config, toConfig(request));

  if (!isCompatible) {
    throw new HttpError(
      409,
      `Benchmark experiment "${request.experimentId}" already exists with a different configuration`,
      {
        experimentId: existing.experimentId,
        problemId: existing.problemId,
        sourceHash: existing.sourceHash,
      },
    );
  }
};

export type BuildDataInput = {
  request: BenchmarkRequest;
  config: BenchmarkConfig;
  sourceHash: string;
  createdAt: string;
  updatedAt: string;
  sizes: number[];
  environment: BenchmarkEnvironment;
  samples: BenchmarkSample[];
  truncations: BenchmarkTruncation[];
};

export const buildBenchmarkData = (input: BuildDataInput): BenchmarkData => ({
  format: BENCHMARK_FORMAT,
  version: BENCHMARK_VERSION,
  experimentId: input.request.experimentId,
  problemId: input.request.problemId,
  sourceHash: input.sourceHash,
  createdAt: input.createdAt,
  updatedAt: input.updatedAt,
  config: input.config,
  sizes: input.sizes,
  limits: resolveBenchmarkLimits(input.request.limits),
  environment: input.environment,
  status: input.truncations.length > 0 ? "truncated" : "completed",
  units: {
    duration: "nanoseconds",
    preparation: "nanoseconds",
  },
  samples: input.samples,
  aggregates: buildBenchmarkAggregates(input.samples),
  truncations: input.truncations,
});

export const createBenchmarkTruncation = (
  family: BenchmarkFamily,
  size: number,
  reason: BenchmarkTruncationReason,
  message: string,
  occurredAt: Date,
): BenchmarkTruncation => ({
  familyId: family.id,
  familyKind: family.kind,
  size,
  reason,
  message,
  occurredAt: occurredAt.toISOString(),
});
