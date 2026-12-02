import { z } from "zod";
import {
  pythonBlockMapSchema,
  type PythonBlockMap,
  type PythonInstrumentationData,
  type PythonRunCaseResult,
  type PythonRunEffectiveLimits,
  type PythonRunRequest,
  type PythonTestCase,
} from "@shared";

export type PythonInstrumentationRunner = (
  request: PythonRunRequest,
) => Promise<PythonInstrumentationData>;

export const instrumentationCountsSchema = z.object({
  blockIterations: z.record(z.string(), z.number().int().nonnegative()),
  lineEvents: z.record(z.string(), z.number().int().nonnegative()),
  lineEventsByLine: z.record(z.string(), z.number().int().nonnegative()),
});

export type InstrumentationCounts = z.infer<typeof instrumentationCountsSchema>;

export const instrumentationHarnessResultSchema = z.object({
  status: z.enum(["success", "exception"]),
  actualOutput: z.unknown().optional(),
  error: z
    .object({
      type: z.string(),
      message: z.string(),
      traceback: z.string().optional(),
    })
    .optional(),
  durationMs: z.number().nonnegative(),
  instrumentationMs: z.number().nonnegative(),
  executionMs: z.number().nonnegative(),
  blockMap: pythonBlockMapSchema.optional(),
  counts: instrumentationCountsSchema.optional(),
});

export type InstrumentationHarnessResult = z.infer<typeof instrumentationHarnessResultSchema>;

export type InstrumentationCaseExecutionInput = {
  request: PythonRunRequest;
  testCase: PythonTestCase;
  index: number;
  limits: PythonRunEffectiveLimits;
  timeoutMs: number;
  pythonBinary: string;
  maxBlocks: number;
};

export type InstrumentationCaseExecution = {
  result: PythonRunCaseResult;
  blockMap?: PythonBlockMap;
  counts?: InstrumentationCounts;
  instrumentationMs: number;
  executionMs: number;
};
