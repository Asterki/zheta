import type { BenchmarkEffectiveLimits, PythonRunLimits } from "@shared";

import { env } from "../../config/env";
import { resolvePythonRunLimits } from "../pythonRunner/limits";

export const resolveBenchmarkLimits = (
  requested?: PythonRunLimits,
): BenchmarkEffectiveLimits => ({
  ...resolvePythonRunLimits(requested),
  maxInputSize: env.BENCHMARK_MAX_INPUT_SIZE,
  maxTotalMs: env.BENCHMARK_MAX_TOTAL_MS,
  maxSamples: env.BENCHMARK_MAX_SAMPLES,
});
