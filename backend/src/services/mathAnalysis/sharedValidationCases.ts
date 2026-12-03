import type { ValidationTestCase } from "@shared";

const linearCode = "def count(n):\n    for i in range(n):\n        x = 1\n";

const sequentialCode =
  "def sequential(n, m):\n" +
  "    for i in range(n):\n" +
  "        x = 1\n" +
  "    for j in range(m):\n" +
  "        y = 1\n";

const searchCode =
  "def search(n, target):\n" +
  "    for i in range(n):\n" +
  "        if i == target:\n" +
  "            x = 1\n";

const triangularCode =
  "def triangular(n):\n" +
  "    for i in range(n - 1):\n" +
  "        for j in range(i + 1, n):\n" +
  "            x = 1\n";

const emptyRangeCode =
  "def empty(n):\n" +
  "    for i in range(5, 2):\n" +
  "        x = 1\n";

const mutatedBoundCode =
  "def bad(n):\n" +
  "    for i in range(n):\n" +
  "        n = n + 1\n" +
  "        x = 1\n";

const dynamicCode = "def unsafe(n):\n    eval('1')\n";

export const SHARED_VALIDATION_CASES: ValidationTestCase[] = [
  {
    caseId: "linear-n0",
    description: "Un ciclo lineal con n = 0 no ejecuta el cuerpo.",
    code: linearCode,
    functionName: "count",
    mode: "exact_equality",
    samples: [
      {
        caseId: "linear-n0",
        label: "n=0",
        bindings: { n: 0 },
        observedOperations: 0,
        targetBlockKind: "for_loop",
      },
    ],
  },
  {
    caseId: "linear-n1",
    description: "Un ciclo lineal con n = 1 ejecuta el cuerpo una vez.",
    code: linearCode,
    functionName: "count",
    mode: "exact_equality",
    samples: [
      {
        caseId: "linear-n1",
        label: "n=1",
        bindings: { n: 1 },
        observedOperations: 1,
        targetBlockKind: "for_loop",
      },
    ],
  },
  {
    caseId: "empty-range",
    description: "range(5, 2) está vacío y su cuerpo cuesta cero.",
    code: emptyRangeCode,
    functionName: "empty",
    mode: "exact_equality",
    samples: [
      {
        caseId: "empty-range",
        label: "n=0",
        bindings: { n: 0 },
        observedOperations: 0,
        targetBlockKind: "for_loop",
      },
    ],
  },
  {
    caseId: "sequential-blocks",
    description: "Dos ciclos consecutivos suman sus costos: n + m.",
    code: sequentialCode,
    functionName: "sequential",
    mode: "exact_equality",
    samples: [
      {
        caseId: "sequential-blocks",
        bindings: { n: 3, m: 4 },
        observedOperations: 7,
      },
    ],
  },
  {
    caseId: "best-worst-same-n",
    description: "Dos entradas del mismo tamaño n comparan mejor y peor caso contra una cota superior.",
    code: searchCode,
    functionName: "search",
    mode: "upper_bound_inequality",
    samples: [
      {
        caseId: "best-worst-same-n",
        label: "mejor caso: target aparece al inicio",
        bindings: { n: 10, target: 0 },
        observedOperations: 1,
      },
      {
        caseId: "best-worst-same-n",
        label: "peor caso: target no aparece",
        bindings: { n: 10, target: -1 },
        observedOperations: 20,
      },
    ],
  },
  {
    caseId: "triangular-loop",
    description: "El ciclo triangular produce n(n-1)/2 operaciones.",
    code: triangularCode,
    functionName: "triangular",
    mode: "exact_equality",
    samples: [
      {
        caseId: "triangular-loop",
        label: "n=5",
        bindings: { n: 5 },
        observedOperations: 10,
        targetBlockKind: "for_loop",
        targetBlockLabelIncludes: "range(n - 1)",
      },
    ],
  },
  {
    caseId: "mutated-bound-rejection",
    description: "La mutación de una cota de ciclo impide una derivación simbólica confiable.",
    code: mutatedBoundCode,
    functionName: "bad",
    mode: "unsupported_rejection",
    samples: [],
    expectedUnsupportedReason: "loop_bound_mutated",
  },
  {
    caseId: "dynamic-call-rejection",
    description: "Una llamada dinámica como eval se rechaza explícitamente.",
    code: dynamicCode,
    functionName: "unsafe",
    mode: "unsupported_rejection",
    samples: [],
    expectedUnsupportedReason: "dynamic_construct",
  },
];
