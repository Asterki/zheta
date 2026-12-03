import { z } from "zod";

import { pythonRunEffectiveLimitsSchema, pythonRunLimitsSchema } from "./pythonRunner.schema";

export const BENCHMARK_FORMAT = "zheta.python-benchmark" as const;
export const BENCHMARK_VERSION = 1 as const;
export const BENCHMARK_TIME_UNIT = "nanoseconds" as const;
export const BENCHMARK_MAX_SIZES = 12;
export const BENCHMARK_MAX_REPETITIONS = 20;
export const BENCHMARK_MAX_WARMUP_REPETITIONS = 5;
export const BENCHMARK_MAX_FAMILIES = 2;

export const benchmarkIdentifierSchema = z
  .string()
  .min(1)
  .max(80)
  .regex(
    /^[a-z0-9][a-z0-9-]*$/,
    "Expected lowercase letters, digits, and hyphens, starting with a letter or digit",
  );

/**
 * A generator describes only preparation. The benchmark harness builds the
 * arguments before the timer starts, so generation cost never enters a sample.
 */
export const benchmarkGeneratorSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("ascending-integers") }),
  z.object({ kind: z.literal("descending-integers") }),
  z.object({ kind: z.literal("shuffled-integers") }),
  z.object({
    kind: z.literal("random-integers"),
    maxValue: z.number().int().min(1).max(10_000_000).optional(),
  }),
  z.object({
    kind: z.literal("integer"),
    multiplier: z.number().int().min(1).max(1_000).optional(),
  }),
]);

export type BenchmarkGenerator = z.infer<typeof benchmarkGeneratorSchema>;

export const benchmarkFamilyKindSchema = z.enum(["distinct", "repeated"]);

export type BenchmarkFamilyKind = z.infer<typeof benchmarkFamilyKindSchema>;

export const benchmarkFamilySchema = z.object({
  id: benchmarkIdentifierSchema,
  kind: benchmarkFamilyKindSchema,
});

export type BenchmarkFamily = z.infer<typeof benchmarkFamilySchema>;

export const DEFAULT_BENCHMARK_FAMILIES: BenchmarkFamily[] = [
  { id: "distinct", kind: "distinct" },
  { id: "repeated", kind: "repeated" },
];

/**
 * `distinct` derives a different seed for every measured repetition. `repeated`
 * reuses one seed, so every repetition receives an equivalent fresh copy.
 */
export const benchmarkFamiliesSchema = z
  .array(benchmarkFamilySchema)
  .min(1)
  .max(BENCHMARK_MAX_FAMILIES)
  .default(DEFAULT_BENCHMARK_FAMILIES)
  .refine(
    (families) => new Set(families.map((family) => family.id)).size === families.length,
    "Expected unique family identifiers",
  );

export const benchmarkSizesSchema = z
  .array(z.number().int().min(1).max(10_000_000))
  .min(1)
  .max(BENCHMARK_MAX_SIZES)
  .refine(
    (sizes) =>
      sizes.every((size, index) => index === 0 || size > (sizes[index - 1] ?? Number.MAX_SAFE_INTEGER)),
    "Expected strictly increasing sizes",
  );

/**
 * Collected sizes can grow across multiple runs of the same experiment. The
 * request still limits one run to a small ladder.
 */
export const benchmarkCollectedSizesSchema = z
  .array(z.number().int().min(1).max(10_000_000))
  .max(128)
  .refine(
    (sizes) =>
      sizes.every((size, index) => index === 0 || size > (sizes[index - 1] ?? Number.MAX_SAFE_INTEGER)),
    "Expected strictly increasing sizes",
  );

export const benchmarkRequestSchema = z.object({
  experimentId: benchmarkIdentifierSchema,
  problemId: benchmarkIdentifierSchema,
  code: z.string().min(1).max(100_000),
  functionName: z
    .string()
    .min(1)
    .max(128)
    .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "Expected a valid Python identifier"),
  generator: benchmarkGeneratorSchema,
  seed: z.number().int().min(0).max(2_147_483_647).default(1),
  sizes: benchmarkSizesSchema,
  families: benchmarkFamiliesSchema,
  repetitions: z.number().int().min(1).max(BENCHMARK_MAX_REPETITIONS).default(5),
  warmupRepetitions: z
    .number()
    .int()
    .min(0)
    .max(BENCHMARK_MAX_WARMUP_REPETITIONS)
    .default(1),
  limits: pythonRunLimitsSchema.optional(),
});

export const benchmarkConfigSchema = z.object({
  functionName: z
    .string()
    .min(1)
    .max(128)
    .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "Expected a valid Python identifier"),
  generator: benchmarkGeneratorSchema,
  seed: z.number().int().nonnegative(),
  families: benchmarkFamiliesSchema,
  repetitions: z.number().int().positive(),
  warmupRepetitions: z.number().int().nonnegative(),
});

export type BenchmarkConfig = z.infer<typeof benchmarkConfigSchema>;

export const benchmarkSampleSchema = z.object({
  familyId: benchmarkIdentifierSchema,
  familyKind: benchmarkFamilyKindSchema,
  size: z.number().int().positive(),
  repetition: z.number().int().nonnegative(),
  durationNs: z.number().int().nonnegative(),
  preparationNs: z.number().int().nonnegative(),
  timeUnit: z.literal(BENCHMARK_TIME_UNIT),
  inputHash: z.string().min(1).max(128),
});

export type BenchmarkSample = z.infer<typeof benchmarkSampleSchema>;

export const benchmarkAggregateSchema = z.object({
  familyId: benchmarkIdentifierSchema,
  familyKind: benchmarkFamilyKindSchema,
  size: z.number().int().positive(),
  sampleCount: z.number().int().positive(),
  medianNs: z.number().nonnegative(),
  meanNs: z.number().nonnegative(),
  minNs: z.number().nonnegative(),
  maxNs: z.number().nonnegative(),
  standardDeviationNs: z.number().nonnegative(),
  coefficientOfVariation: z.number().nonnegative(),
  distinctInputCount: z.number().int().nonnegative(),
  timeUnit: z.literal(BENCHMARK_TIME_UNIT),
});

export type BenchmarkAggregate = z.infer<typeof benchmarkAggregateSchema>;

export const benchmarkTruncationReasonSchema = z.enum([
  "size-limit",
  "sample-limit",
  "time-budget",
  "timeout",
  "output-limit",
  "resource-limit",
  "exception",
  "protocol-error",
]);

export type BenchmarkTruncationReason = z.infer<typeof benchmarkTruncationReasonSchema>;

export const benchmarkTruncationSchema = z.object({
  familyId: benchmarkIdentifierSchema,
  familyKind: benchmarkFamilyKindSchema,
  size: z.number().int().positive(),
  reason: benchmarkTruncationReasonSchema,
  message: z.string().min(1).max(1_000),
  occurredAt: z.iso.datetime(),
});

export type BenchmarkTruncation = z.infer<typeof benchmarkTruncationSchema>;

export const benchmarkEnvironmentSchema = z.object({
  platform: z.string().min(1),
  arch: z.string().min(1),
  osRelease: z.string().min(1),
  nodeVersion: z.string().min(1),
  pythonVersion: z.string().min(1),
  cpuCount: z.number().int().positive(),
  totalMemoryBytes: z.number().int().positive(),
  measuredAt: z.iso.datetime(),
  isolation: z.object({
    userCodeProcess: z.literal("isolated-python-process"),
    countInstrumentation: z.literal("disabled"),
    inputPreparationTimed: z.literal(false),
    inferenceExclusion: z.literal(true),
  }),
});

export type BenchmarkEnvironment = z.infer<typeof benchmarkEnvironmentSchema>;

export const benchmarkEffectiveLimitsSchema = pythonRunEffectiveLimitsSchema.extend({
  maxInputSize: z.number().int().positive(),
  maxTotalMs: z.number().int().positive(),
  maxSamples: z.number().int().positive(),
});

export type BenchmarkEffectiveLimits = z.infer<typeof benchmarkEffectiveLimitsSchema>;

export const benchmarkStatusSchema = z.enum(["completed", "truncated"]);

export type BenchmarkStatus = z.infer<typeof benchmarkStatusSchema>;

export const benchmarkUnitsSchema = z.object({
  duration: z.literal(BENCHMARK_TIME_UNIT),
  preparation: z.literal(BENCHMARK_TIME_UNIT),
});

export type BenchmarkUnits = z.infer<typeof benchmarkUnitsSchema>;

/**
 * Long-form experiment document. Samples are append-only: a truncated request
 * keeps every sample that was persisted before the interrupted size.
 */
export const benchmarkDataSchema = z.object({
  format: z.literal(BENCHMARK_FORMAT),
  version: z.literal(BENCHMARK_VERSION),
  experimentId: benchmarkIdentifierSchema,
  problemId: benchmarkIdentifierSchema,
  sourceHash: z.string().regex(/^[a-f0-9]{64}$/),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  config: benchmarkConfigSchema,
  sizes: benchmarkCollectedSizesSchema,
  limits: benchmarkEffectiveLimitsSchema,
  environment: benchmarkEnvironmentSchema,
  status: benchmarkStatusSchema,
  units: benchmarkUnitsSchema,
  samples: z.array(benchmarkSampleSchema),
  aggregates: z.array(benchmarkAggregateSchema),
  truncations: z.array(benchmarkTruncationSchema),
});

export type BenchmarkData = z.infer<typeof benchmarkDataSchema>;

/**
 * Stable M03 export: the long-form experiment plus an `exportedAt` timestamp.
 * Consumers should key series by `familyId` and `size` and must not assume one
 * family exists.
 */
export const benchmarkExportSchema = benchmarkDataSchema.extend({
  exportedAt: z.iso.datetime(),
});

export type BenchmarkExport = z.infer<typeof benchmarkExportSchema>;

export const benchmarkExportParamsSchema = z.object({
  experimentId: benchmarkIdentifierSchema,
});
