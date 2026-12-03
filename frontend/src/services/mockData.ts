/*datos simulados para cada escenario (éxito, solución incorrecta, análisis incompleto, timeout, estado 
desconocido). Con la variable VITE_USE_MOCKS, los servicios devuelven estos datos o llaman al backend real 
sin que los componentes se enteren.*/

import type { CodeBlockAnalysis } from '../types/analysis';
import type { JobStatus, StageState, TestCaseResult, TestSummary } from '../types/job';
import type { Problem, SubmitResponse } from '../types/problem';
import type { GrowthReportResponse } from '../types/reports';

// SUPUESTO PROVISIONAL: datos simulados para F01 mientras se implementa B01.
export const MOCK_PROBLEMS: Problem[] = [
  {
    id: 'prob-suma-pares',
    title: 'Suma de pares',
    statement: 'Suma los números pares de una lista.',
    signature: 'def solve(arr: list[int]) -> int',
    starterCode: `def solve(arr: list[int]) -> int:
    total = 0
    for x in arr:
        if x % 2 == 0:
            total += x
    return total
`,
    restrictions: ['1 ≤ n ≤ 10⁵', '|aᵢ| ≤ 10⁹'],
    examples: [
      {
        input: '[1, 2, 3, 4]',
        output: '6',
        explanation: 'Los números pares son 2 y 4, cuya suma es 6.',
      },
    ],
  },
  {
    id: 'prob-busqueda-binaria',
    title: 'Búsqueda en arreglo ordenado',
    statement:
      'Dado un arreglo ordenado de enteros ascendentemente y un objetivo, devuelve el índice del objetivo o -1 si no existe.',
    signature: 'def solve(arr: list[int], target: int) -> int',
    starterCode: `def solve(arr: list[int], target: int) -> int:
    izquierda = 0
    derecha = len(arr) - 1
    while izquierda <= derecha:
        medio = (izquierda + derecha) // 2
        if arr[medio] == target:
            return medio
        elif arr[medio] < target:
            izquierda = medio + 1
        else:
            derecha = medio - 1
    return -1
`,
    restrictions: ['1 ≤ n ≤ 10⁶', '-10⁹ ≤ arr[i], target ≤ 10⁹'],
    examples: [
      { input: 'arr = [2, 5, 8, 12, 16], target = 12', output: '3' },
      { input: 'arr = [2, 5, 8, 12, 16], target = 7', output: '-1' },
    ],
  },
  {
    id: 'prob-pares-iguales',
    title: 'Conteo de pares iguales',
    statement:
      'Cuenta cuántos pares de índices (i, j) con i < j cumplen que arr[i] == arr[j].',
    signature: 'def solve(arr: list[int]) -> int',
    starterCode: `def solve(arr: list[int]) -> int:
    conteo = 0
    n = len(arr)
    for i in range(n):
        for j in range(i + 1, n):
            if arr[i] == arr[j]:
                conteo += 1
    return conteo
`,
    restrictions: ['1 ≤ n ≤ 5 × 10³', '0 ≤ arr[i] ≤ 10⁴'],
    examples: [{ input: '[1, 2, 1, 1]', output: '3' }],
  },
];

// SUPUESTO PROVISIONAL: respuesta exitosa simulada.
export const MOCK_SUBMIT_SUCCESS: SubmitResponse = {
  success: true,
  jobId: 'job_8f3a21',
};

// SUPUESTO PROVISIONAL: error de validación simulado. La interfaz pone el prefijo.
export const MOCK_SUBMIT_VALIDATION_ERROR: SubmitResponse = {
  success: false,
  validationErrors: [
    {
      line: 1,
      code: 'SIGNATURE_MISMATCH',
      message: 'La firma no coincide con la esperada',
    },
  ],
};

// SUPUESTO PROVISIONAL: resultados de trabajos simulados para F02. Los estados,
// etapas y contadores reales llegarán con B01.
export interface MockJobResult {
  status: JobStatus;
  stages: StageState[];
  tests?: TestSummary;
}

const MOCK_MIXED_TEST_CASES: TestCaseResult[] = [
  {
    id: 'caso-1',
    status: 'OK',
    inputPreview: '[2, 4, 6]',
    expectedOutput: '12',
    actualOutput: '12',
    executionTimeMs: 18,
  },
  {
    id: 'caso-2',
    status: 'OK',
    inputPreview: '[1, 3, 5]',
    expectedOutput: '0',
    actualOutput: '0',
    executionTimeMs: 12,
  },
  {
    id: 'caso-3',
    status: 'OK',
    inputPreview: '[]',
    expectedOutput: '0',
    actualOutput: '0',
    executionTimeMs: 8,
  },
  {
    id: 'caso-4',
    status: 'OK',
    inputPreview: '[10, 20]',
    expectedOutput: '30',
    actualOutput: '30',
    executionTimeMs: 10,
  },
  {
    id: 'caso-5',
    status: 'FALLO',
    inputPreview: '[1, 2, 3, 4]',
    expectedOutput: '6',
    actualOutput: '10',
    executionTimeMs: 15,
  },
  {
    id: 'caso-6',
    status: 'TIMEOUT',
    inputPreview: 'Lista de 100 000 elementos',
    errorMessage: 'Se excedió el límite de 2000 ms.',
    executionTimeMs: 2000,
  },
  {
    id: 'caso-7',
    status: 'EXCEPCION',
    inputPreview: 'None',
    errorMessage: "TypeError: 'NoneType' object is not iterable",
    executionTimeMs: 5,
  },
];

const MOCK_APPROVED_TEST_CASES: TestCaseResult[] = [
  {
    id: 'caso-1',
    status: 'OK',
    inputPreview: '[2, 4]',
    expectedOutput: '6',
    actualOutput: '6',
    executionTimeMs: 9,
  },
  {
    id: 'caso-2',
    status: 'OK',
    inputPreview: '[]',
    expectedOutput: '0',
    actualOutput: '0',
    executionTimeMs: 4,
  },
  {
    id: 'caso-3',
    status: 'OK',
    inputPreview: '[1, 3]',
    expectedOutput: '0',
    actualOutput: '0',
    executionTimeMs: 6,
  },
];

const MOCK_MIXED_TESTS: TestSummary = {
  verdict: 'INCORRECTA',
  ok: 4,
  failed: 1,
  timeout: 1,
  exceptions: 1,
  cases: MOCK_MIXED_TEST_CASES,
};

const MOCK_APPROVED_TESTS: TestSummary = {
  verdict: 'APROBADA',
  ok: 3,
  failed: 0,
  timeout: 0,
  exceptions: 0,
  cases: MOCK_APPROVED_TEST_CASES,
};

export const MOCK_JOB_RESULTS_BY_PROBLEM: Record<string, MockJobResult> = {
  'prob-suma-pares': {
    status: 'COMPLETADO',
    stages: [
      { name: 'PRUEBAS', status: 'COMPLETADA' },
      { name: 'PROFILING', status: 'COMPLETADA' },
      { name: 'MODELADO', status: 'COMPLETADA' },
    ],
    tests: MOCK_MIXED_TESTS,
  },
  'prob-busqueda-binaria': {
    status: 'INCOMPLETO',
    stages: [
      { name: 'PRUEBAS', status: 'COMPLETADA' },
      {
        name: 'PROFILING',
        status: 'FALLIDA',
        errorMessage: 'El perfilador no pudo completar la medición.',
      },
      {
        name: 'MODELADO',
        status: 'OMITIDA',
        errorMessage: 'Depende del resultado del profiling.',
      },
    ],
    tests: MOCK_APPROVED_TESTS,
  },
  'prob-pares-iguales': {
    status: 'ERROR',
    stages: [
      {
        name: 'PRUEBAS',
        status: 'FALLIDA',
        errorMessage: 'El ejecutor de pruebas se detuvo inesperadamente.',
      },
      { name: 'PROFILING', status: 'OMITIDA' },
      { name: 'MODELADO', status: 'OMITIDA' },
    ],
  },
};

export const MOCK_DEFAULT_JOB_RESULT: MockJobResult = {
  status: 'ERROR',
  stages: [
    {
      name: 'PRUEBAS',
      status: 'FALLIDA',
      errorMessage: 'No se encontró información simulada para este trabajo.',
    },
    { name: 'PROFILING', status: 'OMITIDA' },
    { name: 'MODELADO', status: 'OMITIDA' },
  ],
};

// SUPUESTO PROVISIONAL: bloques, métricas y derivaciones simuladas para F03.
// La estructura real depende de B01/E02/E03.
const MOCK_SUMA_BLOCKS: CodeBlockAnalysis[] = [
  {
    blockId: 'bloque-solve',
    label: 'solve (líneas 1 a 6)',
    startLine: 1,
    endLine: 6,
    iterations: { value: 10000, unit: 'ops', provenance: 'OBSERVADO' },
    inclusiveTime: { value: 2, unit: 'ms', provenance: 'OBSERVADO' },
    exclusiveTime: { value: 0.1, unit: 'ms', provenance: 'ESTIMADO' },
    memoryPeak: { value: 0.4, unit: 'MiB', provenance: 'OBSERVADO' },
    isCompatible: true,
    derivation: {
      expressionLatex: 'T(n) = c_1 \\cdot n + c_2',
      simplifiedLatex: 'T(n) = \\Theta(n)',
      asymptoticClass: 'Θ(n)',
      assumptions: [
        'Cada iteración del recorrido tiene costo constante.',
        'El arreglo de entrada cabe en memoria.',
      ],
      limitations: [
        'No modela el costo de operar con enteros de tamaño arbitrario.',
      ],
      provenance: 'DERIVADO',
    },
  },
  {
    blockId: 'bloque-for',
    label: 'for (líneas 3 a 5)',
    startLine: 3,
    endLine: 5,
    iterations: { value: 10000, unit: 'ops', provenance: 'OBSERVADO' },
    inclusiveTime: { value: 1.8, unit: 'ms', provenance: 'OBSERVADO' },
    exclusiveTime: { value: 0.9, unit: 'ms', provenance: 'ESTIMADO' },
    isCompatible: true,
    derivation: {
      expressionLatex: 'T(n) = c_1 \\cdot n + c_2',
      simplifiedLatex: 'T(n) = \\Theta(n)',
      asymptoticClass: 'Θ(n)',
      assumptions: [
        'Cada iteración del recorrido tiene costo constante.',
        'El tamaño de la entrada se representa con n.',
      ],
      limitations: [
        'No incluye el costo de la creación inicial de la lista.',
      ],
      provenance: 'DERIVADO',
    },
  },
  {
    blockId: 'bloque-if',
    label: 'if (líneas 4 a 5)',
    startLine: 4,
    endLine: 5,
    iterations: { value: 5000, unit: 'ops', provenance: 'ESTIMADO' },
    inclusiveTime: { value: 0.9, unit: 'ms', provenance: 'OBSERVADO' },
    exclusiveTime: { value: 0.4, unit: 'ms', provenance: 'ESTIMADO' },
    isCompatible: true,
    derivation: {
      expressionLatex: 'T(n) = c_2 \\cdot \\frac{n}{2}',
      simplifiedLatex: 'T(n) = \\Theta(n)',
      asymptoticClass: 'Θ(n)',
      assumptions: [
        'La mitad de los elementos cumplen la condición del if.',
      ],
      limitations: [
        'El supuesto de distribución uniforme puede no cumplirse.',
      ],
      provenance: 'DERIVADO',
    },
  },
  {
    blockId: 'bloque-return',
    label: 'return (línea 6)',
    startLine: 6,
    endLine: 6,
    iterations: { value: 1, unit: 'ops', provenance: 'OBSERVADO' },
    inclusiveTime: { value: 0.02, unit: 'ms', provenance: 'OBSERVADO' },
    exclusiveTime: { value: 0.02, unit: 'ms', provenance: 'OBSERVADO' },
    isCompatible: true,
    derivation: {
      expressionLatex: 'T(n) = c_3',
      simplifiedLatex: 'T(n) = \\Theta(1)',
      asymptoticClass: 'Θ(1)',
      assumptions: ['El retorno tiene costo constante.'],
      limitations: ['No considera el costo de conversión de tipos.'],
      provenance: 'DERIVADO',
    },
  },
];

const MOCK_BUSQUEDA_BLOCKS_INCOMPLETE: CodeBlockAnalysis[] = [
  {
    blockId: 'bloque-while',
    label: 'while (líneas 4 a 11)',
    startLine: 4,
    endLine: 11,
    isCompatible: false,
    incompatibilityReason:
      'El profiling no se completó; no hay métricas observadas ni derivación para este bloque.',
  },
  {
    blockId: 'bloque-if',
    label: 'if / elif / else (líneas 6 a 11)',
    startLine: 6,
    endLine: 11,
    isCompatible: false,
    incompatibilityReason:
      'El modelado se omitió porque depende del resultado del profiling.',
  },
];

export const MOCK_BLOCK_ANALYSIS_BY_PROBLEM: Record<
  string,
  CodeBlockAnalysis[]
> = {
  'prob-suma-pares': MOCK_SUMA_BLOCKS,
  'prob-busqueda-binaria': MOCK_BUSQUEDA_BLOCKS_INCOMPLETE,
};

// SUPUESTO PROVISIONAL: reporte de crecimiento simulado para F04. La forma real
// de los puntos, curvas y sugerencias llegará con B01/E04/M03.
const MOCK_SUMA_GROWTH_REPORT: GrowthReportResponse = {
  jobId: 'job_simulado',
  inputFamily: 'n (longitud de la lista)',
  selectedComplexityFamily: 'Θ(n)',
  isFitInconclusive: false,
  fitErrorMetric: { name: 'R²', value: 0.992 },
  dataPoints: [
    {
      n: 1000,
      timeValue: 0.18,
      timeUnit: 'ms',
      memoryValue: 0.32,
      memoryUnit: 'MiB',
      provenance: 'OBSERVADO',
      isReservedEvaluationPoint: false,
      timeStdDev: 0.01,
      memoryStdDev: 0.02,
    },
    {
      n: 2000,
      timeValue: 0.36,
      timeUnit: 'ms',
      memoryValue: 0.64,
      memoryUnit: 'MiB',
      provenance: 'OBSERVADO',
      isReservedEvaluationPoint: false,
      timeStdDev: 0.02,
      memoryStdDev: 0.03,
    },
    {
      n: 4000,
      timeValue: 0.72,
      timeUnit: 'ms',
      memoryValue: 1.28,
      memoryUnit: 'MiB',
      provenance: 'OBSERVADO',
      isReservedEvaluationPoint: false,
      timeStdDev: 0.03,
      memoryStdDev: 0.05,
    },
    {
      n: 8000,
      timeValue: 1.45,
      timeUnit: 'ms',
      memoryValue: 2.56,
      memoryUnit: 'MiB',
      provenance: 'OBSERVADO',
      isReservedEvaluationPoint: false,
      timeStdDev: 0.05,
      memoryStdDev: 0.08,
    },
    {
      n: 16000,
      timeValue: 2.92,
      timeUnit: 'ms',
      memoryValue: 5.12,
      memoryUnit: 'MiB',
      provenance: 'ESTIMADO',
      isReservedEvaluationPoint: false,
      timeStdDev: 0.09,
      memoryStdDev: 0.12,
    },
    {
      n: 32000,
      timeValue: 5.88,
      timeUnit: 'ms',
      memoryValue: 10.24,
      memoryUnit: 'MiB',
      provenance: 'OBSERVADO',
      isReservedEvaluationPoint: true,
      timeStdDev: 0.15,
      memoryStdDev: 0.2,
    },
  ],
  candidateCurves: [
    {
      id: 'tiempo-lineal',
      familyLabel: 'O(n)',
      formulaLatex: 'T(n) = c \\cdot n',
      metric: 'TIEMPO',
      unit: 'ms',
      rSquared: 0.992,
      points: [
        { n: 1000, value: 0.18 },
        { n: 2000, value: 0.36 },
        { n: 4000, value: 0.73 },
        { n: 8000, value: 1.46 },
        { n: 16000, value: 2.93 },
        { n: 32000, value: 5.86 },
      ],
    },
    {
      id: 'tiempo-nlogn',
      familyLabel: 'O(n log n)',
      formulaLatex: 'T(n) = c \\cdot n \\log n',
      metric: 'TIEMPO',
      unit: 'ms',
      rSquared: 0.945,
      points: [
        { n: 1000, value: 0.18 },
        { n: 2000, value: 0.4 },
        { n: 4000, value: 0.87 },
        { n: 8000, value: 1.88 },
        { n: 16000, value: 4.04 },
        { n: 32000, value: 8.66 },
      ],
    },
    {
      id: 'memoria-lineal',
      familyLabel: 'O(n)',
      formulaLatex: 'M(n) = c \\cdot n',
      metric: 'MEMORIA',
      unit: 'MiB',
      rSquared: 0.998,
      points: [
        { n: 1000, value: 0.32 },
        { n: 2000, value: 0.64 },
        { n: 4000, value: 1.28 },
        { n: 8000, value: 2.56 },
        { n: 16000, value: 5.12 },
        { n: 32000, value: 10.24 },
      ],
    },
    {
      id: 'memoria-constante',
      familyLabel: 'O(1)',
      formulaLatex: 'M(n) = c',
      metric: 'MEMORIA',
      unit: 'MiB',
      rSquared: 0.31,
      points: [
        { n: 1000, value: 0.32 },
        { n: 2000, value: 0.32 },
        { n: 4000, value: 0.32 },
        { n: 8000, value: 0.32 },
        { n: 16000, value: 0.32 },
        { n: 32000, value: 0.32 },
      ],
    },
  ],
  aiStatus: 'DISPONIBLE',
  aiSuggestions: [
    {
      id: 'sugerencia-comprension',
      title: 'Usar una suma por comprensión',
      explanation:
        'Puedes reemplazar el bucle por una suma de comprensión para reducir la sobrecarga del intérprete.',
      suggestedCode:
        'def solve(arr: list[int]) -> int:\n    return sum(x for x in arr if x % 2 == 0)',
      targetLines: { startLine: 2, endLine: 5 },
      provenance: 'SUGERIDO_IA',
    },
    {
      id: 'sugerencia-memoria',
      title: 'Mantener el enfoque iterativo',
      explanation:
        'La versión actual no materializa listas intermedias; conserva ese enfoque si el arreglo es grande.',
      targetLines: { startLine: 3, endLine: 5 },
      provenance: 'SUGERIDO_IA',
    },
  ],
};

const MOCK_BUSQUEDA_GROWTH_REPORT: GrowthReportResponse = {
  jobId: 'job_simulado',
  inputFamily: 'n (longitud del arreglo)',
  selectedComplexityFamily: null,
  isFitInconclusive: true,
  inconclusiveReason:
    'El profiling falló antes de recolectar puntos suficientes para ajustar una familia.',
  dataPoints: [],
  candidateCurves: [],
  aiStatus: 'NO_DISPONIBLE',
  aiSuggestions: [],
};

const MOCK_ERROR_GROWTH_REPORT: GrowthReportResponse = {
  jobId: 'job_simulado',
  inputFamily: 'No disponible',
  selectedComplexityFamily: null,
  isFitInconclusive: true,
  inconclusiveReason:
    'El trabajo terminó con error antes de generar mediciones.',
  dataPoints: [],
  candidateCurves: [],
  aiStatus: 'ERROR',
  aiSuggestions: [],
};

export const MOCK_GROWTH_REPORT_BY_PROBLEM: Record<
  string,
  GrowthReportResponse
> = {
  'prob-suma-pares': MOCK_SUMA_GROWTH_REPORT,
  'prob-busqueda-binaria': MOCK_BUSQUEDA_GROWTH_REPORT,
};

export const MOCK_GROWTH_ERROR_REPORT: GrowthReportResponse =
  MOCK_ERROR_GROWTH_REPORT;