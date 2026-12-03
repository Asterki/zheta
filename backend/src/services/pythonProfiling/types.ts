import { z } from "zod";
import {
  pythonBlockMapSchema,
  pythonProfilingPhaseSchema,
  pythonProfilingPhaseStatusSchema,
  pythonRunCaseErrorSchema,
  type PythonBlockMap,
  type PythonProfilingData,
  type PythonRunCaseError,
  type PythonRunCaseResult,
  type PythonRunEffectiveLimits,
  type PythonRunRequest,
  type PythonTestCase,
} from "@shared";

export type PythonProfilingRunner = (
  request: PythonRunRequest,
) => Promise<PythonProfilingData>;

export const profilingHarnessResultSchema = z.object({
  phase: pythonProfilingPhaseSchema,
  status: z.enum(["success", "exception"]),
  callDurationNs: z.number().int().nonnegative(),
  actualOutput: z.unknown().optional(),
  error: pythonRunCaseErrorSchema.optional(),
  blockMap: pythonBlockMapSchema.optional(),
  blockMapError: pythonRunCaseErrorSchema.optional(),
  lineMetrics: z
    .array(
      z.object({
        line: z.number().int().positive(),
        hits: z.number().int().nonnegative(),
        selfTimeNs: z.number().int().nonnegative(),
      }),
    )
    .optional(),
  memory: z
    .object({
      currentTracedBytes: z.number().int().nonnegative(),
      peakTracedBytes: z.number().int().nonnegative(),
    })
    .optional(),
});

export type ProfilingHarnessResult = z.infer<typeof profilingHarnessResultSchema>;

export type RawLineMetric = {
  line: number;
  hits: number;
  selfTimeNs: number;
};

export type ProfilingPhaseExecution = {
  status: z.infer<typeof pythonProfilingPhaseStatusSchema>;
  durationNs: number;
  lineMetrics: RawLineMetric[];
  error?: PythonRunCaseError;
};

export type MemoryPhaseExecution = {
  status: z.infer<typeof pythonProfilingPhaseStatusSchema>;
  peakTracedBytes: number;
  currentTracedBytes: number;
  error?: PythonRunCaseError;
};

export type ProfilingCaseExecution = {
  result: PythonRunCaseResult;
  baselineDurationNs: number;
  profiling: ProfilingPhaseExecution;
  memory: MemoryPhaseExecution;
  blockMap?: PythonBlockMap;
};

export type ProfilingCaseExecutionInput = {
  request: PythonRunRequest;
  testCase: PythonTestCase;
  index: number;
  limits: PythonRunEffectiveLimits;
  timeoutMs: number;
  deadline: number;
  pythonBinary: string;
  maxBlocks: number;
};
