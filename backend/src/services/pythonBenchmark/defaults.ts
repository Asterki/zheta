import { resolve } from "node:path";

import { env } from "../../config/env";
import { inferenceGate } from "../inference/inferenceGate";
import { prepareBenchmarkContext } from "./context";
import { runBenchmarkSize } from "./caseExecution";
import { createFileBenchmarkStore } from "./store";
import type { BenchmarkServiceDependencies } from "./types";

export const defaultBenchmarkStore = createFileBenchmarkStore(
  resolve(env.BENCHMARK_DATA_DIR),
);

export const defaultBenchmarkDependencies: BenchmarkServiceDependencies = {
  store: defaultBenchmarkStore,
  gate: inferenceGate,
  runner: runBenchmarkSize,
  prepareContext: prepareBenchmarkContext,
  now: () => new Date(),
};
