import type { PythonRunEffectiveLimits, PythonRunLimits } from "@shared";

import { env } from "../../config/env";

const MIN_TIMEOUT_MS = 50;
const MIN_MEMORY_MB = 16;
const MIN_PROCESSES = 1;
const MIN_OUTPUT_BYTES = 256;
const MAX_OUTPUT_BYTES = 65_536;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

export const resolvePythonRunLimits = (requested?: PythonRunLimits): PythonRunEffectiveLimits => ({
  timeoutMs: clamp(
    requested?.timeoutMs ?? env.PYTHON_RUNNER_DEFAULT_TIMEOUT_MS,
    MIN_TIMEOUT_MS,
    env.PYTHON_RUNNER_MAX_TIMEOUT_MS,
  ),
  memoryLimitMb: clamp(
    requested?.memoryLimitMb ?? env.PYTHON_RUNNER_DEFAULT_MEMORY_MB,
    MIN_MEMORY_MB,
    env.PYTHON_RUNNER_MAX_MEMORY_MB,
  ),
  maxProcesses: clamp(
    requested?.maxProcesses ?? env.PYTHON_RUNNER_MAX_PROCESSES,
    MIN_PROCESSES,
    env.PYTHON_RUNNER_MAX_PROCESSES,
  ),
  maxOutputBytes: clamp(
    requested?.maxOutputBytes ?? env.PYTHON_RUNNER_DEFAULT_MAX_OUTPUT_BYTES,
    MIN_OUTPUT_BYTES,
    MAX_OUTPUT_BYTES,
  ),
});
