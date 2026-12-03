import type { RequestHandler } from "express";
import {
  success,
  type FitCurvesRequest,
  type FitCurvesResponse,
  type MathAnalysisRequest,
  type MathAnalysisResponse,
  type MathDemoResponse,
  type ValidateMathSuiteRequest,
  type ValidateMathSuiteResponse,
} from "@shared";

import { analyzeCode } from "../../services/mathAnalysis/analyzeCodeService";
import { fitEmpiricalCurves } from "../../services/mathAnalysis/fitEmpiricalCurves";
import { runThreePillarDemo } from "../../services/mathAnalysis/runThreePillarDemo";
import { runValidationSuite } from "../../services/mathAnalysis/validationSuite";
import { getValidatedBody } from "../../utils/validatedInput";

export const analyzeMathCode: RequestHandler<
  Record<string, string>,
  MathAnalysisResponse
> = async (req, res) => {
  const request = getValidatedBody<MathAnalysisRequest>(req);
  const data = await analyzeCode(request);

  res.status(200).json(success(data));
};

export const fitCurves: RequestHandler<Record<string, string>, FitCurvesResponse> = (
  req,
  res,
) => {
  const request = getValidatedBody<FitCurvesRequest>(req);
  const data = fitEmpiricalCurves(request);

  res.status(200).json(success(data));
};

export const validateMathSuite: RequestHandler<
  Record<string, string>,
  ValidateMathSuiteResponse
> = async (req, res) => {
  const request = getValidatedBody<ValidateMathSuiteRequest>(req);
  const data = await runValidationSuite(request);

  res.status(200).json(success(data));
};

export const getMathDemo: RequestHandler<Record<string, string>, MathDemoResponse> = async (
  _req,
  res,
) => {
  const data = await runThreePillarDemo();

  res.status(200).json(success(data));
};
