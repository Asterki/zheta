import type { z } from "zod";

import {
  mathAnalysisRequestSchema,
  mathAnalysisResultSchema,
} from "../schemas/mathAnalysis.schema";
import {
  curveFitRequestSchema,
  curveFitResultSchema,
} from "../schemas/curveFitting.schema";
import {
  threePillarDemoReportSchema,
  validationSuiteReportSchema,
  validationSuiteRequestSchema,
} from "../schemas/mathValidation.schema";
import type { ApiResponse } from "./response";

export type MathAnalysisRequest = z.infer<typeof mathAnalysisRequestSchema>;

export type MathAnalysisResponseData = z.infer<typeof mathAnalysisResultSchema>;

export type MathAnalysisResponse = ApiResponse<MathAnalysisResponseData>;

export type FitCurvesRequest = z.infer<typeof curveFitRequestSchema>;

export type CurveFitRequest = FitCurvesRequest;

export type FitCurvesResponseData = z.infer<typeof curveFitResultSchema>;

export type FitCurvesResponse = ApiResponse<FitCurvesResponseData>;

export type ValidateMathSuiteRequest = z.infer<typeof validationSuiteRequestSchema>;

export type ValidationSuiteRequest = ValidateMathSuiteRequest;

export type ValidateMathSuiteResponseData = z.infer<typeof validationSuiteReportSchema>;

export type ValidateMathSuiteResponse = ApiResponse<ValidateMathSuiteResponseData>;

export type MathDemoResponseData = z.infer<typeof threePillarDemoReportSchema>;

export type MathDemoResponse = ApiResponse<MathDemoResponseData>;
