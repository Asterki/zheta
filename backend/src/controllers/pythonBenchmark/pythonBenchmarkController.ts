import type { RequestHandler } from "express";
import {
  success,
  type BenchmarkExportParams,
  type BenchmarkExportResponse,
  type BenchmarkRequest,
  type BenchmarkResponse,
} from "@shared";

import {
  executePythonBenchmark,
  exportPythonBenchmark,
} from "../../services/pythonBenchmark/service";
import { getValidatedBody, getValidatedParams } from "../../utils/validatedInput";

export const runPythonBenchmark: RequestHandler<
  Record<string, string>,
  BenchmarkResponse
> = async (req, res) => {
  const request = getValidatedBody<BenchmarkRequest>(req);
  const data = await executePythonBenchmark(request);

  res.status(200).json(success(data));
};

export const exportPythonBenchmarkData: RequestHandler<
  BenchmarkExportParams,
  BenchmarkExportResponse
> = async (req, res) => {
  const params = getValidatedParams<BenchmarkExportParams>(req);
  const data = await exportPythonBenchmark(params.experimentId);

  res.status(200).json(success(data));
};
