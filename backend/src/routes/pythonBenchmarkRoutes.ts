import { Router } from "express";
import { benchmarkExportParamsSchema, benchmarkRequestSchema } from "@shared";

import {
  exportPythonBenchmarkData,
  runPythonBenchmark,
} from "../controllers/pythonBenchmark/pythonBenchmarkController";
import { validateBody, validateParams } from "../middleware/validateMiddleware";

export const pythonBenchmarkRouter = Router();

pythonBenchmarkRouter.post("/", validateBody(benchmarkRequestSchema), runPythonBenchmark);
pythonBenchmarkRouter.get(
  "/:experimentId/export",
  validateParams(benchmarkExportParamsSchema),
  exportPythonBenchmarkData,
);
