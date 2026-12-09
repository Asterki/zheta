import { z } from "zod";

/** 1-based lines and 0-based columns, matching CPython's `ast` coordinates. */
export const mathSourceSpanSchema = z.object({
  startLine: z.number().int().positive(),
  endLine: z.number().int().positive(),
  startCol: z.number().int().nonnegative(),
  endCol: z.number().int().nonnegative(),
});

export type MathSourceSpan = z.infer<typeof mathSourceSpanSchema>;

export const mathBlockKindSchema = z.enum([
  "module",
  "function",
  "sequence",
  "for_loop",
  "while_loop",
  "conditional",
  "statement",
]);

export type MathBlockKind = z.infer<typeof mathBlockKindSchema>;

export const unsupportedConstructReasonSchema = z.enum([
  "unmodeled_call",
  "unbounded_loop",
  "loop_bound_mutated",
  "non_constant_step",
  "dynamic_construct",
  "unsupported_syntax",
]);

export type UnsupportedConstructReason = z.infer<typeof unsupportedConstructReasonSchema>;

export const analysisResultKindSchema = z.enum([
  "exact",
  "upper_bound",
  "best_case",
  "worst_case",
  "estimate",
  "unknown",
]);

export type AnalysisResultKind = z.infer<typeof analysisResultKindSchema>;

export const mathInputParameterSchema = z.object({
  symbol: z.string().min(1).max(120),
  description: z.string().min(1).max(300),
  sourceType: z.enum(["collection", "scalar", "matrix", "string", "other"]),
});

export type MathInputParameter = z.infer<typeof mathInputParameterSchema>;

export const mathAnalysisBlockSchema = z.object({
  blockId: z.string().min(1).max(200),
  parentId: z.string().min(1).max(200).nullable(),
  childrenIds: z.array(z.string().min(1).max(200)),
  kind: mathBlockKindSchema,
  label: z.string().min(1).max(300),
  sourceSpan: mathSourceSpanSchema,
  unitCostExpression: z.string().min(1),
  frequencyExpression: z.string().min(1),
  rawExpression: z.string().min(1),
  simplifiedExpression: z.string().min(1),
  expandedExpression: z.string().min(1),
  spaceExpression: z.string().min(1),
  isExact: z.boolean(),
  assumptions: z.array(z.string()),
});

export type MathAnalysisBlock = z.infer<typeof mathAnalysisBlockSchema>;

export const unsupportedConstructSchema = z.object({
  blockId: z.string().min(1).max(200),
  reason: unsupportedConstructReasonSchema,
  detail: z.string().min(1).max(500),
  sourceSpan: mathSourceSpanSchema,
});

export type UnsupportedConstruct = z.infer<typeof unsupportedConstructSchema>;

export const mathAnalysisResultSchema = z.object({
  resultKind: analysisResultKindSchema,
  rootBlockId: z.string().min(1).max(200),
  inputParameters: z.array(mathInputParameterSchema),
  problemFamily: z.string().min(1).max(160),
  exactExpression: z.string().min(1).nullable(),
  bestCaseExpression: z.string().min(1).nullable(),
  worstCaseExpression: z.string().min(1).nullable(),
  asymptoticUpperBound: z.string().min(1).nullable(),
  memoryExpression: z.string().min(1).nullable(),
  asymptoticSpaceBound: z.string().min(1).nullable(),
  assumptions: z.array(z.string()),
  blocks: z.array(mathAnalysisBlockSchema).min(1),
  unsupportedConstructs: z.array(unsupportedConstructSchema),
  analysisMs: z.number().nonnegative(),
});

export type MathAnalysisResult = z.infer<typeof mathAnalysisResultSchema>;

export const mathAnalysisRequestSchema = z.object({
  code: z.string().min(1).max(100_000),
  functionName: z
    .string()
    .min(1)
    .max(128)
    .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "Expected a valid Python identifier")
    .optional(),
  problemFamily: z.string().min(1).max(160).optional(),
  inputParameters: z.array(mathInputParameterSchema).max(20).optional(),
});

