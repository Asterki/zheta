import type {
  CurveFitObservation,
  E02ObservedSample,
  ThreePillarDemoReport,
} from "@shared";

import { analyzeCode } from "./analyzeCodeService";
import { fitEmpiricalCurves } from "./fitEmpiricalCurves";

const DEMO_CODE =
  "def triangular(n):\n" +
  "    for i in range(n - 1):\n" +
  "        for j in range(i + 1, n):\n" +
  "            x = 1\n";

const DEMO_FUNCTION = "triangular";
const DEMO_FAMILY = "triangular_input_size";

export const DEMO_E02_SAMPLES: E02ObservedSample[] = [
  {
    caseId: "three-pillar-demo",
    label: "n=10",
    bindings: { n: 10 },
    observedOperations: 45,
    targetBlockKind: "for_loop",
    targetBlockLabelIncludes: "range(n - 1)",
  },
  {
    caseId: "three-pillar-demo",
    label: "n=20",
    bindings: { n: 20 },
    observedOperations: 190,
    targetBlockKind: "for_loop",
    targetBlockLabelIncludes: "range(n - 1)",
  },
  {
    caseId: "three-pillar-demo",
    label: "n=40",
    bindings: { n: 40 },
    observedOperations: 780,
    targetBlockKind: "for_loop",
    targetBlockLabelIncludes: "range(n - 1)",
  },
];

export const DEMO_E04_TIMINGS: CurveFitObservation[] = Array.from(
  { length: 10 },
  (_, index) => {
    const n = (index + 1) * 10;
    const operations = (n * (n - 1)) / 2;
    const jitter = 1 + ((index % 3) - 1) * 0.01;

    return {
      n,
      value: Number((operations * 0.0002 * jitter).toFixed(8)),
      unit: "ms",
      inputFamily: DEMO_FAMILY,
    };
  },
);

export type ThreePillarDemoInput = {
  code?: string;
  functionName?: string;
  problemFamily?: string;
  e02Samples?: E02ObservedSample[];
  e04Timings?: CurveFitObservation[];
};

export const runThreePillarDemo = async (
  input: ThreePillarDemoInput = {},
): Promise<ThreePillarDemoReport> => {
  const code = input.code ?? DEMO_CODE;
  const functionName = input.functionName ?? DEMO_FUNCTION;
  const problemFamily = input.problemFamily ?? DEMO_FAMILY;
  const e02Samples = input.e02Samples ?? DEMO_E02_SAMPLES;
  const e04Timings = input.e04Timings ?? DEMO_E04_TIMINGS;

  const analysis = await analyzeCode({
    code,
    functionName,
    problemFamily,
  });
  const fit = fitEmpiricalCurves({ observations: e04Timings });

  return {
    generatedAt: new Date().toISOString(),
    subject: {
      code,
      functionName,
      problemFamily,
    },
    symbolic: {
      pillar: "deductive_symbolic",
      formula: analysis.exactExpression ?? analysis.worstCaseExpression,
      result: analysis,
    },
    empirical: {
      pillar: "observed_empirical",
      e02Samples,
      e04Timings,
      note: "Los conteos E02 y los tiempos E04 se reportan como observaciones crudas; no se convierten en probabilidades ni en demostraciones.",
    },
    fitted: {
      pillar: "experimental_fit",
      result: fit,
      note: "El ajuste sólo describe compatibilidad empírica dentro del rango probado; no demuestra la complejidad.",
    },
  };
};
