import { z } from "zod";
import type {
  PythonRunData,
  PythonRunEffectiveLimits,
  PythonRunRequest,
  PythonTestCase,
} from "@shared";

export type PythonRunner = (request: PythonRunRequest) => Promise<PythonRunData>;

export const harnessResultSchema = z.object({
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
});

export type HarnessResult = z.infer<typeof harnessResultSchema>;

export type PythonCaseExecutionInput = {
  request: PythonRunRequest;
  testCase: PythonTestCase;
  index: number;
  limits: PythonRunEffectiveLimits;
  timeoutMs: number;
  pythonBinary: string;
};

export type ProcessOutcome = {
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  outputExceeded: boolean;
  spawnError?: Error;
  durationMs: number;
};
