import "dotenv/config";

import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().min(1).default("0.0.0.0"),
  PORT: z.coerce.number().int().positive().max(65535).default(3000),
  CORS_ORIGIN: z.string().min(1).default("http://localhost:5173"),
  FRONTEND_DIR: z.string().min(1).default("frontend/dist"),
  PISTON_URL: z.url().default("http://localhost:2000"),
  LITELLM_URL: z.url().default("http://localhost:4000"),
  LITELLM_MASTER_KEY: z.string().min(1).default("sk-zheta-local"),
  PYTHON_RUNNER_MODE: z.enum(["real", "mock"]).default("real"),
  PYTHON_RUNNER_PYTHON_BIN: z.string().optional(),
  PYTHON_RUNNER_DEFAULT_TIMEOUT_MS: z.coerce.number().int().min(50).max(10_000).default(3000),
  PYTHON_RUNNER_MAX_TIMEOUT_MS: z.coerce.number().int().min(50).max(10_000).default(10_000),
  PYTHON_RUNNER_DEFAULT_MEMORY_MB: z.coerce.number().int().min(16).max(512).default(128),
  PYTHON_RUNNER_MAX_MEMORY_MB: z.coerce.number().int().min(16).max(512).default(512),
  PYTHON_RUNNER_MAX_PROCESSES: z.coerce.number().int().min(1).max(64).default(16),
  PYTHON_RUNNER_DEFAULT_MAX_OUTPUT_BYTES: z.coerce
    .number()
    .int()
    .min(256)
    .max(65_536)
    .default(16_384),
  PYTHON_RUNNER_MAX_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(2),
  PYTHON_RUNNER_QUEUE_TIMEOUT_MS: z.coerce.number().int().min(100).max(60_000).default(10_000),
  PYTHON_RUNNER_MAX_TOTAL_MS: z.coerce.number().int().min(100).max(120_000).default(30_000),
  PYTHON_INSTRUMENTATION_MAX_BLOCKS: z.coerce.number().int().min(1).max(20_000).default(2_000),
  PYTHON_INSTRUMENTATION_MAX_TOTAL_MS: z.coerce
    .number()
    .int()
    .min(100)
    .max(180_000)
    .default(60_000),
  PYTHON_PROFILING_MAX_BLOCKS: z.coerce.number().int().min(1).max(20_000).default(2_000),
  PYTHON_PROFILING_MAX_TOTAL_MS: z.coerce
    .number()
    .int()
    .min(100)
    .max(240_000)
    .default(90_000),
  BENCHMARK_MAX_INPUT_SIZE: z.coerce.number().int().min(100).max(10_000_000).default(1_000_000),
  BENCHMARK_MAX_TOTAL_MS: z.coerce
    .number()
    .int()
    .min(1_000)
    .max(600_000)
    .default(120_000),
  BENCHMARK_MAX_SAMPLES: z.coerce.number().int().min(1).max(10_000).default(400),
  BENCHMARK_INFERENCE_LOCK_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(100)
    .max(120_000)
    .default(30_000),
  BENCHMARK_DATA_DIR: z.string().min(1).default(".data/benchmarks"),
  MATH_ANALYZER_TIMEOUT_MS: z.coerce.number().int().min(500).max(120_000).default(60_000),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error("Invalid environment variables:");
  console.error(z.prettifyError(parsedEnv.error));
  process.exit(1);
}

export const env = {
  ...parsedEnv.data,
  corsOrigins: parsedEnv.data.CORS_ORIGIN.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
};

export type Env = typeof env;
