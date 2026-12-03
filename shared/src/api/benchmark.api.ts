import type { z } from "zod";

import {
  benchmarkDataSchema,
  benchmarkExportParamsSchema,
  benchmarkExportSchema,
  benchmarkRequestSchema,
} from "../schemas/benchmark.schema";
import type { ApiResponse } from "./response";

export type BenchmarkRequest = z.infer<typeof benchmarkRequestSchema>;

export type BenchmarkResponseData = z.infer<typeof benchmarkDataSchema>;

export type BenchmarkExportResponseData = z.infer<typeof benchmarkExportSchema>;

export type BenchmarkExportParams = z.infer<typeof benchmarkExportParamsSchema>;

export type BenchmarkResponse = ApiResponse<BenchmarkResponseData>;

export type BenchmarkExportResponse = ApiResponse<BenchmarkExportResponseData>;
