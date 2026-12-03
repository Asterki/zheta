import { createHash } from "node:crypto";
import type {
  BenchmarkData,
  BenchmarkExport,
  BenchmarkRequest,
  BenchmarkSample,
  BenchmarkTruncation,
} from "@shared";

import { HttpError } from "../../utils/httpError";
import { defaultBenchmarkDependencies, defaultBenchmarkStore } from "./defaults";
import {
  assertCompatible,
  buildBenchmarkData,
  createBenchmarkTruncation,
  toConfig,
} from "./document";
import { resolveBenchmarkLimits } from "./limits";
import type { BenchmarkStore } from "./store";
import type { BenchmarkServiceDependencies } from "./types";

const collectBenchmark = async (
  request: BenchmarkRequest,
  deps: BenchmarkServiceDependencies,
): Promise<BenchmarkData> => {
  const startedAt = deps.now();
  const context = await deps.prepareContext();
  const limits = resolveBenchmarkLimits(request.limits);
  const sourceHash = createHash("sha256").update(request.code).digest("hex");
  const existing = await deps.store.get(request.experimentId);

  if (existing) {
    assertCompatible(existing, request, sourceHash);
  }

  const config = toConfig(request);
  const createdAt = existing?.createdAt ?? startedAt.toISOString();
  const sizes = [...(existing?.sizes ?? [])];
  const samples: BenchmarkSample[] = [...(existing?.samples ?? [])];
  const truncations: BenchmarkTruncation[] = [...(existing?.truncations ?? [])];
  const deadline = performance.now() + limits.maxTotalMs;

  const snapshot = (): BenchmarkData =>
    buildBenchmarkData({
      request,
      config,
      sourceHash,
      createdAt,
      updatedAt: deps.now().toISOString(),
      sizes,
      environment: context.environment,
      samples,
      truncations,
    });

  let wasStopped = false;

  for (const family of request.families) {
    for (const size of request.sizes) {
      if (wasStopped) {
        break;
      }

      if (size > limits.maxInputSize) {
        truncations.push(
          createBenchmarkTruncation(
            family,
            size,
            "size-limit",
            `Size ${size} exceeds the configured maximum of ${limits.maxInputSize}`,
            deps.now(),
          ),
        );
        wasStopped = true;
        continue;
      }

      if (samples.length + request.repetitions > limits.maxSamples) {
        truncations.push(
          createBenchmarkTruncation(
            family,
            size,
            "sample-limit",
            `The experiment reached the configured maximum of ${limits.maxSamples} samples`,
            deps.now(),
          ),
        );
        wasStopped = true;
        continue;
      }

      const remaining = deadline - performance.now();

      if (remaining <= 0) {
        truncations.push(
          createBenchmarkTruncation(
            family,
            size,
            "time-budget",
            `The experiment exceeded its total budget of ${limits.maxTotalMs}ms`,
            deps.now(),
          ),
        );
        wasStopped = true;
        continue;
      }

      const execution = await deps.runner({
        request,
        family,
        size,
        limits,
        timeoutMs: Math.max(1, Math.min(limits.timeoutMs, Math.floor(remaining))),
        pythonBinary: context.pythonBinary,
      });

      samples.push(...execution.samples);

      if (execution.samples.length > 0 && !sizes.includes(size)) {
        sizes.push(size);
        sizes.sort((left, right) => left - right);
      }

      if (execution.failure) {
        truncations.push(
          createBenchmarkTruncation(
            family,
            size,
            execution.failure.reason,
            execution.failure.message,
            deps.now(),
          ),
        );
        wasStopped = true;
      }

      await deps.store.save(snapshot());
    }
  }

  const data = snapshot();
  await deps.store.save(data);

  return data;
};

export const executePythonBenchmark = (
  request: BenchmarkRequest,
  deps: BenchmarkServiceDependencies = defaultBenchmarkDependencies,
): Promise<BenchmarkData> => deps.gate.runExclusive(() => collectBenchmark(request, deps));

export const exportPythonBenchmark = async (
  experimentId: string,
  store: BenchmarkStore = defaultBenchmarkStore,
  now: () => Date = () => new Date(),
): Promise<BenchmarkExport> => {
  const data = await store.get(experimentId);

  if (!data) {
    throw new HttpError(404, `Benchmark experiment "${experimentId}" was not found`);
  }

  return {
    ...data,
    exportedAt: now().toISOString(),
  };
};
