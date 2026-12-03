import type {
  E02ObservedSample,
  MathAnalysisBlock,
  MathAnalysisRequest,
  MathAnalysisResult,
  ValidateMathSuiteRequest,
  ValidationBindings,
  ValidationCaseResult,
  ValidationDisagreementDiagnostic,
  ValidationSuiteReport,
} from "@shared";

import { analyzeCode } from "./analyzeCodeService";
import { SHARED_VALIDATION_CASES } from "./sharedValidationCases";

type Token =
  | { kind: "number"; value: string; position: number }
  | { kind: "identifier"; value: string; position: number }
  | { kind: "symbol"; value: string; position: number };

const TOKEN_PATTERN =
  /\s*(?:(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|(\*\*|\/\/|[-+*/^(),]))/g;

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  E: Math.E,
};

const MAX_PARSE_DEPTH = 200;

export class SafeExpressionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SafeExpressionError";
  }
}

const tokenize = (expression: string): Token[] => {
  const tokens: Token[] = [];
  let lastIndex = 0;

  TOKEN_PATTERN.lastIndex = 0;

  for (let match = TOKEN_PATTERN.exec(expression); match !== null; match = TOKEN_PATTERN.exec(expression)) {
    if (match.index !== lastIndex) {
      throw new SafeExpressionError(
        `Unexpected token at position ${lastIndex} in expression "${expression}"`,
      );
    }

    lastIndex = TOKEN_PATTERN.lastIndex;
    const [, numberValue, identifierValue, symbolValue] = match;

    if (numberValue !== undefined) {
      tokens.push({ kind: "number", value: numberValue, position: match.index });
    } else if (identifierValue !== undefined) {
      tokens.push({ kind: "identifier", value: identifierValue, position: match.index });
    } else if (symbolValue !== undefined) {
      tokens.push({ kind: "symbol", value: symbolValue, position: match.index });
    }
  }

  if (lastIndex !== expression.length) {
    throw new SafeExpressionError(
      `Unexpected token at position ${lastIndex} in expression "${expression}"`,
    );
  }

  return tokens;
};

class ExpressionParser {
  private index = 0;
  private depth = 0;

  constructor(
    private readonly tokens: Token[],
    private readonly bindings: ValidationBindings,
  ) {}

  parse(): number {
    const value = this.parseExpression();

    if (this.index !== this.tokens.length) {
      const token = this.tokens[this.index];
      throw new SafeExpressionError(
        `Unexpected token ${token?.value ?? "<end>"} at position ${token?.position ?? 0}`,
      );
    }

    if (!Number.isFinite(value)) {
      throw new SafeExpressionError("The evaluated expression is not finite");
    }

    return value;
  }

  private parseExpression(): number {
    this.enter();

    let value = this.parseTerm();

    while (this.matchSymbol("+") || this.matchSymbol("-")) {
      const operator = this.previous();
      const right = this.parseTerm();
      value = operator === "+" ? value + right : value - right;
    }

    this.leave();
    return value;
  }

  private parseTerm(): number {
    let value = this.parseUnary();

    while (
      this.matchSymbol("*") ||
      this.matchSymbol("/") ||
      this.matchSymbol("//")
    ) {
      const operator = this.previous();
      const right = this.parseUnary();

      if ((operator === "/" || operator === "//") && right === 0) {
        throw new SafeExpressionError("Division by zero in arithmetic expression");
      }

      if (operator === "*") {
        value *= right;
      } else if (operator === "/") {
        value /= right;
      } else {
        value = Math.floor(value / right);
      }
    }

    return value;
  }

  private parseUnary(): number {
    if (this.matchSymbol("+")) {
      return this.parseUnary();
    }

    if (this.matchSymbol("-")) {
      return -this.parseUnary();
    }

    return this.parsePower();
  }

  private parsePower(): number {
    const base = this.parsePrimary();

    if (this.matchSymbol("**") || this.matchSymbol("^")) {
      const exponent = this.parseUnary();
      const value = base ** exponent;

      if (!Number.isFinite(value)) {
        throw new SafeExpressionError("Exponentiation produced a non-finite value");
      }

      return value;
    }

    return base;
  }

  private parsePrimary(): number {
    this.enter();

    const token = this.peek();

    if (token === undefined) {
      throw new SafeExpressionError("Unexpected end of arithmetic expression");
    }

    if (token.kind === "number") {
      this.index += 1;
      this.leave();
      return Number(token.value);
    }

    if (token.kind === "identifier") {
      this.index += 1;

      if (this.matchSymbol("(")) {
        const args = this.parseArguments();
        this.leave();
        return this.applyFunction(token.value, args);
      }

      this.leave();

      if (Object.prototype.hasOwnProperty.call(this.bindings, token.value)) {
        const binding = this.bindings[token.value];

        if (binding === undefined) {
          throw new SafeExpressionError(`Binding "${token.value}" is not defined`);
        }

        return binding;
      }

      if (token.value in CONSTANTS) {
        return CONSTANTS[token.value] ?? 0;
      }

      throw new SafeExpressionError(`Unknown symbol "${token.value}" in arithmetic expression`);
    }

    if (token.kind === "symbol" && token.value === "(") {
      this.index += 1;
      const value = this.parseExpression();
      this.expectSymbol(")");
      this.leave();
      return value;
    }

    throw new SafeExpressionError(
      `Unexpected token ${token.value} at position ${token.position}`,
    );
  }

  private parseArguments(): number[] {
    const args: number[] = [];

    if (this.matchSymbol(")")) {
      return args;
    }

    do {
      args.push(this.parseExpression());
    } while (this.matchSymbol(","));

    this.expectSymbol(")");
    return args;
  }

  private applyFunction(name: string, args: number[]): number {
    if (name === "log" || name === "ln") {
      if (args.length !== 1 || (args[0] ?? 0) <= 0) {
        throw new SafeExpressionError("log() requires one positive argument");
      }

      return Math.log(args[0] ?? 0);
    }

    if (name === "log2") {
      if (args.length !== 1 || (args[0] ?? 0) <= 0) {
        throw new SafeExpressionError("log2() requires one positive argument");
      }

      return Math.log2(args[0] ?? 0);
    }

    if (name === "log10") {
      if (args.length !== 1 || (args[0] ?? 0) <= 0) {
        throw new SafeExpressionError("log10() requires one positive argument");
      }

      return Math.log10(args[0] ?? 0);
    }

    if (name === "sqrt") {
      if (args.length !== 1 || (args[0] ?? 0) < 0) {
        throw new SafeExpressionError("sqrt() requires one non-negative argument");
      }

      return Math.sqrt(args[0] ?? 0);
    }

    if (name === "exp") {
      if (args.length !== 1) {
        throw new SafeExpressionError("exp() requires one argument");
      }

      return Math.exp(args[0] ?? 0);
    }

    if (name === "floor") {
      if (args.length !== 1) {
        throw new SafeExpressionError("floor() requires one argument");
      }

      return Math.floor(args[0] ?? 0);
    }

    if (name === "ceiling" || name === "ceil") {
      if (args.length !== 1) {
        throw new SafeExpressionError("ceiling() requires one argument");
      }

      return Math.ceil(args[0] ?? 0);
    }

    if (name === "Abs" || name === "abs") {
      if (args.length !== 1) {
        throw new SafeExpressionError("abs() requires one argument");
      }

      return Math.abs(args[0] ?? 0);
    }

    if (name === "Max" || name === "max") {
      if (args.length === 0) {
        throw new SafeExpressionError("max() requires at least one argument");
      }

      return Math.max(...args);
    }

    if (name === "Min" || name === "min") {
      if (args.length === 0) {
        throw new SafeExpressionError("min() requires at least one argument");
      }

      return Math.min(...args);
    }

    throw new SafeExpressionError(`Function "${name}" is not allowed in the safe evaluator`);
  }

  private peek(): Token | undefined {
    return this.tokens[this.index];
  }

  private previous(): string {
    return this.tokens[this.index - 1]?.value ?? "";
  }

  private matchSymbol(value: string): boolean {
    const token = this.peek();

    if (token?.kind === "symbol" && token.value === value) {
      this.index += 1;
      return true;
    }

    return false;
  }

  private expectSymbol(value: string): void {
    if (!this.matchSymbol(value)) {
      const token = this.peek();
      throw new SafeExpressionError(
        `Expected "${value}" but found ${token?.value ?? "<end>"}`,
      );
    }
  }

  private enter(): void {
    this.depth += 1;

    if (this.depth > MAX_PARSE_DEPTH) {
      throw new SafeExpressionError("Arithmetic expression is too deeply nested");
    }
  }

  private leave(): void {
    this.depth -= 1;
  }
}

export const evaluateArithmeticExpression = (
  expression: string,
  bindings: ValidationBindings,
): number => {
  const tokens = tokenize(expression);

  if (tokens.length === 0) {
    throw new SafeExpressionError("The arithmetic expression is empty");
  }

  return new ExpressionParser(tokens, bindings).parse();
};

const rootBlock = (result: MathAnalysisResult): MathAnalysisBlock => {
  const block = result.blocks.find((candidate) => candidate.blockId === result.rootBlockId);

  if (!block) {
    throw new Error("Math analysis result does not contain its root block");
  }

  return block;
};

const targetBlock = (
  result: MathAnalysisResult,
  sample: E02ObservedSample,
): MathAnalysisBlock => {
  const matches = result.blocks.filter((block) => {
    if (sample.targetBlockKind && block.kind !== sample.targetBlockKind) {
      return false;
    }

    if (
      sample.targetBlockLabelIncludes &&
      !block.label.includes(sample.targetBlockLabelIncludes)
    ) {
      return false;
    }

    return Boolean(sample.targetBlockKind || sample.targetBlockLabelIncludes);
  });

  return matches[matches.length - 1] ?? rootBlock(result);
};

const createDiagnostic = (
  caseId: string,
  mode: ValidationCaseResult["mode"],
  block: MathAnalysisBlock,
  input: ValidationBindings,
  expected: string,
  observed: unknown,
  detail: string,
): ValidationDisagreementDiagnostic => ({
  caseId,
  mode,
  blockId: block.blockId,
  blockKind: block.kind,
  blockLabel: block.label,
  sourceSpan: block.sourceSpan,
  input,
  expected,
  observed,
  detail,
});

const evaluateCase = async (
  testCase: (typeof SHARED_VALIDATION_CASES)[number],
  analyzer: (request: MathAnalysisRequest) => Promise<MathAnalysisResult>,
): Promise<ValidationCaseResult> => {
  const analysis = await analyzer({
    code: testCase.code,
    ...(testCase.functionName ? { functionName: testCase.functionName } : {}),
    ...(testCase.problemFamily ? { problemFamily: testCase.problemFamily } : {}),
  });
  const diagnostics: ValidationDisagreementDiagnostic[] = [];

  if (testCase.mode === "unsupported_rejection") {
    const reasons = analysis.unsupportedConstructs.map((item) => item.reason);
    const passed = testCase.expectedUnsupportedReason
      ? reasons.includes(testCase.expectedUnsupportedReason)
      : analysis.resultKind === "unknown" || reasons.length > 0;
    const block = analysis.unsupportedConstructs[0]?.blockId
      ? analysis.blocks.find(
          (candidate) => candidate.blockId === analysis.unsupportedConstructs[0]?.blockId,
        ) ?? rootBlock(analysis)
      : rootBlock(analysis);
    const expected = testCase.expectedUnsupportedReason
      ? `unsupported:${testCase.expectedUnsupportedReason}`
      : "unsupported:any";

    if (!passed) {
      diagnostics.push(
        createDiagnostic(
          testCase.caseId,
          testCase.mode,
          block,
          testCase.samples[0]?.bindings ?? {},
          expected,
          reasons,
          "El analizador no reportó la construcción no soportada esperada.",
        ),
      );
    }

    return {
      caseId: testCase.caseId,
      description: testCase.description,
      mode: testCase.mode,
      passed,
      symbolicExpression: null,
      evaluatedSymbolic: null,
      diagnostics,
    };
  }

  let symbolicExpression: string | null = null;
  let evaluatedSymbolic: number | null = null;

  for (const sample of testCase.samples) {
    const block = targetBlock(analysis, sample);
    const expression = block.simplifiedExpression;
    symbolicExpression = symbolicExpression ?? expression;

    if (expression === "unknown") {
      diagnostics.push(
        createDiagnostic(
          testCase.caseId,
          testCase.mode,
          block,
          sample.bindings,
          "expresión simbólica evaluable",
          sample.observedOperations,
          "El bloque objetivo no tiene una expresión simbólica evaluable.",
        ),
      );
      continue;
    }

    let evaluated: number;

    try {
      evaluated = evaluateArithmeticExpression(expression, sample.bindings);
    } catch (error: unknown) {
      diagnostics.push(
        createDiagnostic(
          testCase.caseId,
          testCase.mode,
          block,
          sample.bindings,
          expression,
          sample.observedOperations,
          error instanceof Error ? error.message : "No se pudo evaluar la expresión simbólica.",
        ),
      );
      continue;
    }

    evaluatedSymbolic = evaluatedSymbolic ?? evaluated;
    const passed =
      testCase.mode === "exact_equality"
        ? Math.abs(evaluated - sample.observedOperations) <= 1e-9
        : sample.observedOperations <= evaluated + 1e-9;

    if (!passed) {
      diagnostics.push(
        createDiagnostic(
          testCase.caseId,
          testCase.mode,
          block,
          sample.bindings,
          expression,
          sample.observedOperations,
          testCase.mode === "exact_equality"
            ? `La expresión evaluada (${evaluated}) no coincide con E02 (${sample.observedOperations}).`
            : `E02 (${sample.observedOperations}) supera la cota simbólica (${evaluated}).`,
        ),
      );
    }
  }

  if (testCase.samples.length === 0) {
    diagnostics.push(
      createDiagnostic(
        testCase.caseId,
        testCase.mode,
        rootBlock(analysis),
        {},
        "muestra E02",
        null,
        "El caso no contiene observaciones E02.",
      ),
    );
  }

  return {
    caseId: testCase.caseId,
    description: testCase.description,
    mode: testCase.mode,
    passed: diagnostics.length === 0,
    symbolicExpression,
    evaluatedSymbolic,
    diagnostics,
  };
};

export type ValidationAnalyzer = (
  request: MathAnalysisRequest,
) => Promise<MathAnalysisResult>;

export const runValidationSuite = async (
  request: ValidateMathSuiteRequest = {},
  analyzer: ValidationAnalyzer = analyzeCode,
): Promise<ValidationSuiteReport> => {
  const testCases = request.cases ?? SHARED_VALIDATION_CASES;
  const cases: ValidationCaseResult[] = [];

  for (const testCase of testCases) {
    cases.push(await evaluateCase(testCase, analyzer));
  }

  const passed = cases.filter((result) => result.passed).length;
  const disagreements = cases.flatMap((result) => result.diagnostics);

  return {
    cases,
    disagreements,
    summary: {
      total: cases.length,
      passed,
      failed: cases.length - passed,
      skipped: 0,
    },
  };
};
