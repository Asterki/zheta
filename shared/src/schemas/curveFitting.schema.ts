import { z } from "zod";

export const curveCandidateSchema = z.enum([
  "1",
  "log_n",
  "n",
  "n_log_n",
  "n_squared",
  "n_cubed",
]);

export type CurveCandidate = z.infer<typeof curveCandidateSchema>;

export const curveFitStatusSchema = z.enum(["compatible", "inconclusive", "poor_fit"]);

export type CurveFitStatus = z.infer<typeof curveFitStatusSchema>;

export const curveFitObservationSchema = z.object({
  n: z.number().int().nonnegative(),
  value: z.number().nonnegative(),
  unit: z.string().min(1).max(40),
  inputFamily: z.string().min(1).max(120),
});

export type CurveFitObservation = z.infer<typeof curveFitObservationSchema>;

export const curveFitRequestSchema = z.object({
  observations: z.array(curveFitObservationSchema).min(1).max(5_000),
});

export const curveCandidateFitSchema = z.object({
  candidate: curveCandidateSchema,
  beta0: z.number().nonnegative(),
  beta1: z.number().nonnegative(),
  trainMape: z.number().nonnegative(),
  trainNrmse: z.number().nonnegative(),
  testMape: z.number().nonnegative(),
  testNrmse: z.number().nonnegative(),
  isPositiveSlope: z.boolean(),
});

export type CurveCandidateFit = z.infer<typeof curveCandidateFitSchema>;

export const curveTestedRangeSchema = z.object({
  minN: z.number().int().nonnegative(),
  maxN: z.number().int().nonnegative(),
  trainMaxN: z.number().int().nonnegative(),
  testMinN: z.number().int().nonnegative(),
  distinctSizesCount: z.number().int().nonnegative(),
});

export type CurveTestedRange = z.infer<typeof curveTestedRangeSchema>;

export const curveFitDiagnosticsSchema = z.object({
  trainSizes: z.array(z.number().int().nonnegative()),
  testSizes: z.array(z.number().int().nonnegative()),
  notes: z.array(z.string()),
  candidateComparison: z.array(curveCandidateFitSchema),
});

export type CurveFitDiagnostics = z.infer<typeof curveFitDiagnosticsSchema>;

export const curveFitResultSchema = z.object({
  status: curveFitStatusSchema,
  testedRange: curveTestedRangeSchema,
  selectedCandidate: curveCandidateSchema.nullable(),
  alternatives: z.array(curveCandidateFitSchema),
  summaryStatement: z.string().min(1),
  diagnostics: curveFitDiagnosticsSchema,
});

export type CurveFitResult = z.infer<typeof curveFitResultSchema>;
