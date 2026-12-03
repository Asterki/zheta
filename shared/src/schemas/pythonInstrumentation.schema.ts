import { z } from "zod";

import {
  pythonRunCaseResultSchema,
  pythonRunEffectiveLimitsSchema,
  pythonRunRequestSchema,
  pythonRunSummarySchema,
} from "./pythonRunner.schema";

/**
 * Kinds map one-to-one to the Python suites that receive a block counter.
 * `module`, `function`, and `class` count scope entries; the remaining kinds
 * count suite entries such as loop iterations, branch executions, and handler
 * entries.
 */
export const pythonBlockKindSchema = z.enum([
  "module",
  "function",
  "class",
  "if",
  "else",
  "for",
  "forElse",
  "while",
  "whileElse",
  "with",
  "try",
  "except",
  "tryElse",
  "finally",
  "matchCase",
]);

export type PythonBlockKind = z.infer<typeof pythonBlockKindSchema>;

export const pythonBlockSuiteFieldSchema = z.enum(["body", "orelse", "finalbody"]);

export type PythonBlockSuiteField = z.infer<typeof pythonBlockSuiteFieldSchema>;

/**
 * Python AST coordinates use 1-based lines and 0-based columns. Ranges always
 * point at the original submitted source, never at the instrumented copy.
 */
export const pythonSourceRangeSchema = z.object({
  startLine: z.number().int().positive(),
  startColumn: z.number().int().nonnegative(),
  endLine: z.number().int().positive(),
  endColumn: z.number().int().nonnegative(),
});

export type PythonSourceRange = z.infer<typeof pythonSourceRangeSchema>;

export const pythonBlockSchema = z.object({
  blockId: z.string().min(1).max(160),
  parentBlockId: z.string().min(1).max(160).nullable(),
  kind: pythonBlockKindSchema,
  nodeType: z.string().min(1).max(80),
  suiteField: pythonBlockSuiteFieldSchema,
  label: z.string().min(1).max(200),
  depth: z.number().int().nonnegative(),
  isAsync: z.boolean(),
  sourceRange: pythonSourceRangeSchema,
  headerRange: pythonSourceRangeSchema,
});

export type PythonBlock = z.infer<typeof pythonBlockSchema>;

export const pythonBlockMapSchema = z.object({
  version: z.literal(1),
  sourceHash: z.string().length(64).regex(/^[a-f0-9]{64}$/),
  sourceLineCount: z.number().int().positive(),
  rootBlockId: z.string().min(1).max(160),
  blocks: z.array(pythonBlockSchema).min(1),
  unsupportedConstructs: z.array(z.string().min(1).max(300)),
});

export type PythonBlockMap = z.infer<typeof pythonBlockMapSchema>;

export const pythonEventCountSchema = z.object({
  direct: z.number().int().nonnegative(),
  inclusive: z.number().int().nonnegative(),
});

export type PythonEventCount = z.infer<typeof pythonEventCountSchema>;

/**
 * Direct counts belong only to the block itself. Inclusive counts add every
 * descendant block, so they overlap between ancestors and must never be summed
 * to produce a run total.
 */
export const pythonBlockCountSchema = z.object({
  blockId: z.string().min(1).max(160),
  lineEvents: pythonEventCountSchema,
  blockIterations: pythonEventCountSchema,
});

export type PythonBlockCount = z.infer<typeof pythonBlockCountSchema>;

export const pythonLineEventCountSchema = z.object({
  line: z.number().int().positive(),
  count: z.number().int().nonnegative(),
});

export type PythonLineEventCount = z.infer<typeof pythonLineEventCountSchema>;

/**
 * Totals always equal the sum of direct counts. That keeps nested blocks from
 * duplicating the total number of events.
 */
export const pythonInstrumentationTotalsSchema = z.object({
  lineEvents: z.number().int().nonnegative(),
  blockIterations: z.number().int().nonnegative(),
});

export type PythonInstrumentationTotals = z.infer<typeof pythonInstrumentationTotalsSchema>;

export const pythonInstrumentationCaseSchema = z.object({
  index: z.number().int().nonnegative(),
  name: z.string().min(1).max(120),
  totals: pythonInstrumentationTotalsSchema,
  blocks: z.array(pythonBlockCountSchema),
  lineEventsByLine: z.array(pythonLineEventCountSchema),
  instrumentationMs: z.number().nonnegative(),
  executionMs: z.number().nonnegative(),
});

export type PythonInstrumentationCase = z.infer<typeof pythonInstrumentationCaseSchema>;

export const pythonInstrumentationRequestSchema = pythonRunRequestSchema;

export const pythonInstrumentationDataSchema = z.object({
  mode: z.literal("real"),
  pythonVersion: z.string().min(1).optional(),
  limits: pythonRunEffectiveLimitsSchema,
  results: z.array(pythonRunCaseResultSchema),
  summary: pythonRunSummarySchema,
  blockMap: pythonBlockMapSchema.optional(),
  cases: z.array(pythonInstrumentationCaseSchema),
});

export type PythonInstrumentationData = z.infer<typeof pythonInstrumentationDataSchema>;
