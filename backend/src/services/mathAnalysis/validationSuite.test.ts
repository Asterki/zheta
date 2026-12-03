import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import type { ValidationTestCase } from "@shared";

import { analyzeCode, resolveMathAnalyzerBinary } from "./analyzeCodeService";
import { runValidationSuite, evaluateArithmeticExpression } from "./validationSuite";

const pythonBinary = resolveMathAnalyzerBinary();
const probe = spawnSync(pythonBinary, ["-c", "import sympy"], {
  encoding: "utf8",
  timeout: 10_000,
  windowsHide: true,
});
const isAnalyzerAvailable = probe.status === 0;
const skipReason = isAnalyzerAvailable
  ? false
  : `Python binary "${pythonBinary}" or sympy is not available`;

const triangularCode =
  "def triangular(n):\n" +
  "    for i in range(n - 1):\n" +
  "        for j in range(i + 1, n):\n" +
  "            x = 1\n";

describe("math validation suite", () => {
  it("evaluates SymPy expressions without eval or new Function", () => {
    assert.equal(evaluateArithmeticExpression("n*(n - 1)/2", { n: 5 }), 10);
    assert.equal(evaluateArithmeticExpression("n*log(n)", { n: 4 }), 4 * Math.log(4));
    assert.equal(evaluateArithmeticExpression("Max(0, n - 1)", { n: 0 }), 0);
    assert.throws(
      () => evaluateArithmeticExpression("__import__('os')", {}),
      /Unexpected token/,
    );
    assert.throws(
      () => evaluateArithmeticExpression("open(n)", { n: 1 }),
      /not allowed/,
    );
  });

  it(
    "runs the shared validation cases",
    { skip: skipReason, timeout: 120_000 },
    async () => {
      const report = await runValidationSuite();

      assert.equal(report.summary.total, report.cases.length);
      assert.equal(report.summary.failed, 0, JSON.stringify(report.disagreements, null, 2));
      assert.equal(report.disagreements.length, 0);
      assert.ok(report.cases.some((result) => result.caseId === "triangular-loop"));
      assert.ok(report.cases.some((result) => result.caseId === "empty-range"));
      assert.ok(report.cases.some((result) => result.caseId === "mutated-bound-rejection"));
    },
  );

  it(
    "reports the block and input that produced an intentional disagreement",
    { skip: skipReason, timeout: 60_000 },
    async () => {
      const analysis = await analyzeCode({
        code: triangularCode,
        functionName: "triangular",
      });
      const loopBlock = analysis.blocks.find(
        (block) => block.kind === "for_loop" && block.label.includes("range(n - 1)"),
      );
      const testCase: ValidationTestCase = {
        caseId: "intentional-disagreement",
        description: "Un conteo E02 incorrecto debe señalar el bloque triangular.",
        code: triangularCode,
        functionName: "triangular",
        mode: "exact_equality",
        samples: [
          {
            caseId: "intentional-disagreement",
            bindings: { n: 5 },
            observedOperations: 999,
            targetBlockKind: "for_loop",
            targetBlockLabelIncludes: "range(n - 1)",
          },
        ],
      };
      const report = await runValidationSuite({ cases: [testCase] });

      assert.equal(report.summary.failed, 1);
      assert.equal(report.disagreements.length, 1);

      const diagnostic = report.disagreements[0];

      assert.ok(loopBlock);
      assert.equal(diagnostic?.blockId, loopBlock?.blockId);
      assert.equal(diagnostic?.blockKind, "for_loop");
      assert.deepEqual(diagnostic?.input, { n: 5 });
      assert.equal(diagnostic?.sourceSpan.startLine, 2);
      assert.equal(diagnostic?.observed, 999);
    },
  );
});
