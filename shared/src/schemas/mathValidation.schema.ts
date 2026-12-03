import { z } from "zod";

import {
  mathAnalysisResultSchema,
  mathBlockKindSchema,
  mathSourceSpanSchema,
  unsupportedConstructReasonSchema,
} from "./mathAnalysis.schema";
import { curveFitObservationSchema, curveFitResultSchema } from "./curveFitting.schema";

export const validationModeSchema = z.enum([
  "exact_equality",
  "upper_bound_inequality",
  "unsupported_rejection",
]);

export type ValidationMode = z.infer<typeof validationModeSchema>;

export const validationBindingsSchema = z.record(z.string(), z.number());

export type ValidationBindings = z.infer<typeof validationBindingsSchema>;

export const e02ObservedSampleSchema = z.object({
  caseId: z.string().min(1).max(160),
  label: z.string().min(1).max(160).optional(),
  bindings: validationBindingsSchema,
  observedOperations: z.number().nonnegative(),
  targetBlockKind: mathBlockKindSchema.optional(),
  targetBlockLabelIncludes: z.string().min(1).max(200).optional(),
});

export type E02ObservedSample = z.infer<typeof e02ObservedSampleSchema>;

export const validationTestCaseSchema = z.object({
  caseId: z.string().min(1).max(160),
  description: z.string().min(1).max(500),
  code: z.string().min(1).max(100_000),
  functionName: z
    .string()
    .min(1)
    .max(128)
    .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "Expected a valid Python identifier")
    .optional(),
  problemFamily: z.string().min(1).max(160).optional(),
  mode: validationModeSchema,
  samples: z.array(e02ObservedSampleSchema).max(100).default([]),
  expectedUnsupportedReason: unsupportedConstructReasonSchema.optional(),
});

export type ValidationTestCase = z.infer<typeof validationTestCaseSchema>;

export const validationSuiteRequestSchema = z.object({
  cases: z.array(validationTestCaseSchema).min(1).max(200).optional(),
});

export const validationDisagreementDiagnosticSchema = z.object({
  caseId: z.string().min(1).max(160),
  mode: validationModeSchema,
  blockId: z.string().min(1).max(200),
  blockKind: mathBlockKindSchema,
  blockLabel: z.string().min(1).max(300),
  sourceSpan: mathSourceSpanSchema,
  input: validationBindingsSchema,
  expected: z.string().min(1),
  observed: z.unknown(),
  detail: z.string().min(1).max(500),
});

export type ValidationDisagreementDiagnostic = z.infer<
  typeof validationDisagreementDiagnosticSchema
>;

export const validationCaseResultSchema = z.object({
  caseId: z.string().min(1).max(160),
  description: z.string().min(1).max(500),
  mode: validationModeSchema,
  passed: z.boolean(),
  symbolicExpression: z.string().min(1).nullable(),
  evaluatedSymbolic: z.number().nullable(),
  diagnostics: z.array(validationDisagreementDiagnosticSchema),
});

export type ValidationCaseResult = z.infer<typeof validationCaseResultSchema>;

export const validationSuiteSummarySchema = z.object({
  total: z.number().int().nonnegative(),
  passed: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
});

export type ValidationSuiteSummary = z.infer<typeof validationSuiteSummarySchema>;

export const validationSuiteReportSchema = z.object({
  cases: z.array(validationCaseResultSchema),
  disagreements: z.array(validationDisagreementDiagnosticSchema),
  summary: validationSuiteSummarySchema,
});

export type ValidationSuiteReport = z.infer<typeof validationSuiteReportSchema>;

export const threePillarSymbolicSchema = z.object({
  pillar: z.literal("deductive_symbolic"),
  formula: z.string().min(1).nullable(),
  result: mathAnalysisResultSchema,
});

export type ThreePillarSymbolic = z.infer<typeof threePillarSymbolicSchema>;

export const threePillarEmpiricalSchema = z.object({
  pillar: z.literal("observed_empirical"),
  e02Samples: z.array(e02ObservedSampleSchema),
  e04Timings: z.array(curveFitObservationSchema),
  note: z.string().min(1),
});

export type ThreePillarEmpirical = z.infer<typeof threePillarEmpiricalSchema>;

export const threePillarFitSchema = z.object({
  pillar: z.literal("experimental_fit"),
  result: curveFitResultSchema,
  note: z.string().min(1),
});

export type ThreePillarFit = z.infer<typeof threePillarFitSchema>;

export const threePillarDemoReportSchema = z.object({
  generatedAt: z.iso.datetime(),
  subject: z.object({
    code: z.string().min(1),
    functionName: z.string().min(1).optional(),
    problemFamily: z.string().min(1),
  }),
  symbolic: threePillarSymbolicSchema,
  empirical: threePillarEmpiricalSchema,
  fitted: threePillarFitSchema,
});

export type ThreePillarDemoReport = z.infer<typeof threePillarDemoReportSchema>;
