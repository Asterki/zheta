import { Router } from "express";
import {
  curveFitRequestSchema,
  mathAnalysisRequestSchema,
  validationSuiteRequestSchema,
} from "@shared";

import {
  analyzeMathCode,
  fitCurves,
  getMathDemo,
  validateMathSuite,
} from "../controllers/mathAnalysis/mathAnalysisController";
import { validateBody } from "../middleware/validateMiddleware";

export const mathAnalysisRouter = Router();

mathAnalysisRouter.post("/analyze", validateBody(mathAnalysisRequestSchema), analyzeMathCode);
mathAnalysisRouter.post("/fit-curves", validateBody(curveFitRequestSchema), fitCurves);
mathAnalysisRouter.post(
  "/validate-suite",
  validateBody(validationSuiteRequestSchema),
  validateMathSuite,
);
mathAnalysisRouter.get("/demo", getMathDemo);
