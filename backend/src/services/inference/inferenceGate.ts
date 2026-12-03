import { env } from "../../config/env";
import { createSemaphore } from "../pythonRunner/semaphore";

export type InferenceGate = {
  runExclusive: <T>(task: () => Promise<T>) => Promise<T>;
};

/**
 * Benchmark runs and AI inference share one exclusive lane. Any future
 * LiteLLM/chat client must acquire this gate around its model request so
 * benchmark timings are not polluted by concurrent inference work.
 */
export const createInferenceGate = (
  timeoutMs: number,
  busyMessage = "Inference gate is busy; try again later",
): InferenceGate => {
  const semaphore = createSemaphore(1, busyMessage);

  return {
    runExclusive: async <T>(task: () => Promise<T>): Promise<T> => {
      const release = await semaphore.acquire(timeoutMs);

      try {
        return await task();
      } finally {
        release();
      }
    },
  };
};

export const inferenceGate = createInferenceGate(
  env.BENCHMARK_INFERENCE_LOCK_TIMEOUT_MS,
  "A benchmark is running; inference is paused until it finishes",
);
