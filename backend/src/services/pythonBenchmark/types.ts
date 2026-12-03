import { z } from "zod";
import type {
  BenchmarkEffectiveLimits,
  BenchmarkEnvironment,
  BenchmarkFamily,
  BenchmarkRequest,
  BenchmarkSample,
  BenchmarkTruncationReason,
} from "@shared";

import type { InferenceGate } from "../inference/inferenceGate";
import type { BenchmarkStore } from "./store";

export const benchmarkHarnessSampleSchema = z.object({
  repetition: z.number().int().nonnegative(),
  durationNs: z.number().int().nonnegative(),
  preparationNs: z.number().int().nonnegative(),
  inputHash: z.string().min(1).max(128),
});

export type BenchmarkHarnessSample = z.infer<typeof benchmarkHarnessSampleSchema>;

export const benchmarkHarnessResultSchema = z.object({
  status: z.enum(["success", "exception"]),
  size: z.number().int().positive(),
  familyId: z.string().min(1).max(80),
  familyKind: z.enum(["distinct", "repeated"]),
  samples: z.array(benchmarkHarnessSampleSchema),
  error: z
    .object({
      type: z.string(),
      message: z.string(),
      traceback: z.string().optional(),
    })
    .optional(),
});

export type BenchmarkHarnessResult = z.infer<typeof benchmarkHarnessResultSchema>;

export type BenchmarkSizeInput = {
  request: BenchmarkRequest;
  family: BenchmarkFamily;
  size: number;
  limits: BenchmarkEffectiveLimits;
  timeoutMs: number;
  pythonBinary: string;
};

export type BenchmarkSizeFailure = {
  reason: BenchmarkTruncationReason;
  message: string;
};

export type BenchmarkSizeExecution = {
  samples: BenchmarkSample[];
  failure?: BenchmarkSizeFailure;
};

export type BenchmarkSizeRunner = (
  input: BenchmarkSizeInput,
) => Promise<BenchmarkSizeExecution>;

export type BenchmarkRunContext = {
  environment: BenchmarkEnvironment;
  pythonBinary: string;
};

export type BenchmarkServiceDependencies = {
  store: BenchmarkStore;
  gate: InferenceGate;
  runner: BenchmarkSizeRunner;
  prepareContext: () => Promise<BenchmarkRunContext>;
  now: () => Date;
};
