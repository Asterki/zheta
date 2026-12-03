import { arch, cpus, platform, release, totalmem } from "node:os";
import type { BenchmarkEnvironment } from "@shared";

export const createBenchmarkEnvironment = (
  pythonVersion: string,
  measuredAt: Date,
): BenchmarkEnvironment => ({
  platform: platform(),
  arch: arch(),
  osRelease: release(),
  nodeVersion: process.version,
  pythonVersion,
  cpuCount: Math.max(1, cpus().length),
  totalMemoryBytes: totalmem(),
  measuredAt: measuredAt.toISOString(),
  isolation: {
    userCodeProcess: "isolated-python-process",
    countInstrumentation: "disabled",
    inputPreparationTimed: false,
    inferenceExclusion: true,
  },
});
