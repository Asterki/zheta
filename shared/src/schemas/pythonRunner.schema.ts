import { z } from "zod";

export type PythonValue =
  | string
  | number
  | boolean
  | null
  | PythonValue[]
  | { [key: string]: PythonValue };

export const pythonValueSchema: z.ZodType<PythonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number().refine(Number.isFinite, "Expected a finite number"),
    z.boolean(),
    z.null(),
    z.array(pythonValueSchema),
    z.record(z.string(), pythonValueSchema),
  ]),
);

export const pythonTestCaseSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  args: z.array(pythonValueSchema).max(20).default([]),
  expectedOutput: pythonValueSchema,
});

export type PythonTestCase = z.infer<typeof pythonTestCaseSchema>;

export const pythonRunLimitsSchema = z.object({
  timeoutMs: z.number().int().min(50).max(10_000).optional(),
  memoryLimitMb: z.number().int().min(16).max(512).optional(),
  maxProcesses: z.number().int().min(1).max(64).optional(),
  maxOutputBytes: z.number().int().min(256).max(65_536).optional(),
});

export type PythonRunLimits = z.infer<typeof pythonRunLimitsSchema>;

export const pythonRunRequestSchema = z.object({
  code: z.string().min(1).max(100_000),
  functionName: z
    .string()
    .min(1)
    .max(128)
    .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "Expected a valid Python identifier"),
  tests: z.array(pythonTestCaseSchema).min(1).max(50),
  limits: pythonRunLimitsSchema.optional(),
});

export const pythonRunCaseStatusSchema = z.enum(["passed", "failed", "exception", "timeout"]);

export type PythonRunCaseStatus = z.infer<typeof pythonRunCaseStatusSchema>;

export const pythonRunCaseErrorSchema = z.object({
  type: z.string(),
  message: z.string(),
  traceback: z.string().optional(),
});

export type PythonRunCaseError = z.infer<typeof pythonRunCaseErrorSchema>;

export const pythonRunCaseResultSchema = z.object({
  index: z.number().int().nonnegative(),
  name: z.string(),
  status: pythonRunCaseStatusSchema,
  expectedOutput: pythonValueSchema,
  actualOutput: pythonValueSchema.optional(),
  error: pythonRunCaseErrorSchema.optional(),
  stdout: z.string(),
  stderr: z.string(),
  durationMs: z.number().nonnegative(),
});

export type PythonRunCaseResult = z.infer<typeof pythonRunCaseResultSchema>;

export const pythonRunEffectiveLimitsSchema = z.object({
  timeoutMs: z.number().int().positive(),
  memoryLimitMb: z.number().int().positive(),
  maxProcesses: z.number().int().positive(),
  maxOutputBytes: z.number().int().positive(),
});

export type PythonRunEffectiveLimits = z.infer<typeof pythonRunEffectiveLimitsSchema>;

export const pythonRunSummarySchema = z.object({
  total: z.number().int().nonnegative(),
  passed: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  exceptions: z.number().int().nonnegative(),
  timeouts: z.number().int().nonnegative(),
  durationMs: z.number().nonnegative(),
});

export type PythonRunSummary = z.infer<typeof pythonRunSummarySchema>;

export const pythonRunnerModeSchema = z.enum(["real", "mock"]);

export type PythonRunnerMode = z.infer<typeof pythonRunnerModeSchema>;

export const pythonRunDataSchema = z.object({
  mode: pythonRunnerModeSchema,
  pythonVersion: z.string().optional(),
  limits: pythonRunEffectiveLimitsSchema,
  results: z.array(pythonRunCaseResultSchema),
  summary: pythonRunSummarySchema,
});

export type PythonRunData = z.infer<typeof pythonRunDataSchema>;
