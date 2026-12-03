import { z } from "zod";

import { pythonBlockMapSchema } from "./pythonInstrumentation.schema";
import {
  pythonRunCaseErrorSchema,
  pythonRunCaseResultSchema,
  pythonRunEffectiveLimitsSchema,
  pythonRunRequestSchema,
  pythonRunSummarySchema,
} from "./pythonRunner.schema";

export const PYTHON_PROFILING_TIME_UNIT = "nanoseconds" as const;
export const PYTHON_PROFILING_MEMORY_UNIT = "bytes" as const;

export const pythonProfilingPhaseSchema = z.enum(["baseline", "profiling", "memory"]);

export type PythonProfilingPhase = z.infer<typeof pythonProfilingPhaseSchema>;

export const pythonProfilingPhaseStatusSchema = z.enum(["measured", "skipped", "error"]);

export type PythonProfilingPhaseStatus = z.infer<typeof pythonProfilingPhaseStatusSchema>;

/**
 * One traced source line. `hits` counts `sys.settrace` line events and
 * `selfTimeNs` is exclusive time: time spent in a callee is attributed to the
 * callee line, so line values can be summed without double-counting.
 */
export const pythonProfilingLineMetricSchema = z.object({
  line: z.number().int().positive(),
  hits: z.number().int().nonnegative(),
  selfTimeNs: z.number().int().nonnegative(),
  timeUnit: z.literal(PYTHON_PROFILING_TIME_UNIT),
});

export type PythonProfilingLineMetric = z.infer<typeof pythonProfilingLineMetricSchema>;

/**
 * Direct block values only cover lines owned by the block. Inclusive values add
 * descendant blocks and therefore overlap between ancestors; never sum the
 * inclusive column to obtain a run total.
 */
export const pythonProfilingBlockMetricSchema = z.object({
  blockId: z.string().min(1).max(160),
  lineHits: z.object({
    direct: z.number().int().nonnegative(),
    inclusive: z.number().int().nonnegative(),
  }),
  selfTimeNs: z.object({
    direct: z.number().int().nonnegative(),
    inclusive: z.number().int().nonnegative(),
  }),
  timeUnit: z.literal(PYTHON_PROFILING_TIME_UNIT),
});

export type PythonProfilingBlockMetric = z.infer<typeof pythonProfilingBlockMetricSchema>;

export const pythonProfilingTotalsSchema = z.object({
  lineHits: z.number().int().nonnegative(),
  selfTimeNs: z.number().int().nonnegative(),
  timeUnit: z.literal(PYTHON_PROFILING_TIME_UNIT),
});

export type PythonProfilingTotals = z.infer<typeof pythonProfilingTotalsSchema>;

export const pythonProfilingMetricsSchema = z.object({
  status: pythonProfilingPhaseStatusSchema,
  durationNs: z.number().int().nonnegative(),
  lineMetrics: z.array(pythonProfilingLineMetricSchema),
  blocks: z.array(pythonProfilingBlockMetricSchema),
  totals: pythonProfilingTotalsSchema,
  error: pythonRunCaseErrorSchema.optional(),
});

export type PythonProfilingMetrics = z.infer<typeof pythonProfilingMetricsSchema>;

/**
 * Scope metadata for the memory measurement. `tracemalloc` reports Python
 * allocations tracked by its allocator hooks; it is not RSS, the process total,
 * the container total, or the host total.
 */
export const pythonProfilingMemoryScopeSchema = z.object({
  tool: z.literal("tracemalloc"),
  unit: z.literal(PYTHON_PROFILING_MEMORY_UNIT),
  isProcessTotal: z.literal(false),
  description: z.string().min(1).max(500),
  includes: z.array(z.string().min(1).max(300)),
  excludes: z.array(z.string().min(1).max(300)),
});

export type PythonProfilingMemoryScope = z.infer<typeof pythonProfilingMemoryScopeSchema>;

export const pythonProfilingMemorySchema = z.object({
  status: pythonProfilingPhaseStatusSchema,
  peakTracedBytes: z.number().int().nonnegative(),
  currentTracedBytes: z.number().int().nonnegative(),
  unit: z.literal(PYTHON_PROFILING_MEMORY_UNIT),
  error: pythonRunCaseErrorSchema.optional(),
});

export type PythonProfilingMemory = z.infer<typeof pythonProfilingMemorySchema>;

export const pythonProfilingBaselineSchema = z.object({
  durationNs: z.number().int().nonnegative(),
  timeUnit: z.literal(PYTHON_PROFILING_TIME_UNIT),
});

export type PythonProfilingBaseline = z.infer<typeof pythonProfilingBaselineSchema>;

export const pythonProfilingCaseSchema = z.object({
  index: z.number().int().nonnegative(),
  name: z.string().min(1).max(120),
  baseline: pythonProfilingBaselineSchema,
  profiling: pythonProfilingMetricsSchema,
  memory: pythonProfilingMemorySchema,
});

export type PythonProfilingCase = z.infer<typeof pythonProfilingCaseSchema>;

export const pythonProfilingRunMetadataSchema = z.object({
  isolatedProcess: z.literal(true),
  tracing: z.boolean(),
  description: z.string().min(1).max(300),
});

export type PythonProfilingRunMetadata = z.infer<typeof pythonProfilingRunMetadataSchema>;

/**
 * Baseline, profiling, and memory tracing are independent executions. Their
 * durations are reported separately and must not be added into a single total.
 */
export const pythonProfilingRunsSchema = z.object({
  baseline: pythonProfilingRunMetadataSchema.extend({ tracing: z.literal(false) }),
  profiling: pythonProfilingRunMetadataSchema.extend({ tracing: z.literal(true) }),
  memory: pythonProfilingRunMetadataSchema.extend({ tracing: z.literal(false) }),
});

export type PythonProfilingRuns = z.infer<typeof pythonProfilingRunsSchema>;

export const pythonProfilingToolMetadataSchema = z.object({
  name: z.string().min(1).max(80),
  unit: z.string().min(1).max(40),
  description: z.string().min(1).max(500),
});

export type PythonProfilingToolMetadata = z.infer<typeof pythonProfilingToolMetadataSchema>;

export const pythonProfilingToolsSchema = z.object({
  baseline: pythonProfilingToolMetadataSchema,
  profiling: pythonProfilingToolMetadataSchema,
  memory: pythonProfilingToolMetadataSchema,
});

export type PythonProfilingTools = z.infer<typeof pythonProfilingToolsSchema>;

export const pythonProfilingUnitsSchema = z.object({
  lineHits: z.literal("count"),
  lineTime: z.literal(PYTHON_PROFILING_TIME_UNIT),
  blockLineHits: z.literal("count"),
  blockTime: z.literal(PYTHON_PROFILING_TIME_UNIT),
  tracedMemory: z.literal(PYTHON_PROFILING_MEMORY_UNIT),
});

export type PythonProfilingUnits = z.infer<typeof pythonProfilingUnitsSchema>;

export const pythonProfilingRequestSchema = pythonRunRequestSchema;

export const pythonProfilingDataSchema = z.object({
  mode: z.literal("real"),
  pythonVersion: z.string().min(1).optional(),
  limits: pythonRunEffectiveLimitsSchema,
  results: z.array(pythonRunCaseResultSchema),
  summary: pythonRunSummarySchema,
  blockMap: pythonBlockMapSchema.optional(),
  runs: pythonProfilingRunsSchema,
  tools: pythonProfilingToolsSchema,
  units: pythonProfilingUnitsSchema,
  memoryScope: pythonProfilingMemoryScopeSchema,
  limitations: z.array(z.string().min(1).max(300)).min(1),
  cases: z.array(pythonProfilingCaseSchema),
});

export type PythonProfilingData = z.infer<typeof pythonProfilingDataSchema>;
