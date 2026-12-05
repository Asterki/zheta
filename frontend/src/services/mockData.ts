/*datos simulados para cada escenario (éxito, solución incorrecta, análisis incompleto, timeout, estado 
desconocido). Con la variable VITE_USE_MOCKS, los servicios devuelven estos datos o llaman al backend real 
sin que los componentes se enteren.*/

import type {
  BlockComplexityProfile,
  CodeBlockAnalysis,
  InputDimension,
} from '../types/analysis';
import type { JobStatus, StageState, TestCaseResult, TestSummary } from '../types/job';
import { FREE_FORM_PROBLEM_ID } from '../data/problemLibrary';
import type { SubmitResponse } from '../types/problem';
import type { GrowthReportResponse } from '../types/reports';

// The exercise library lives in `data/problemLibrary.ts`; keep this alias for
// the existing mock service imports.
export { PROBLEM_LIBRARY as MOCK_PROBLEMS } from '../data/problemLibrary';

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

const createCompletedResult = (): MockJobResult => ({
  status: 'COMPLETADO',
  stages: [
    { name: 'PRUEBAS', status: 'COMPLETADA' },
    { name: 'PROFILING', status: 'COMPLETADA' },
    { name: 'MODELADO', status: 'COMPLETADA' },
  ],
  tests: MOCK_APPROVED_TESTS,
});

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
  [FREE_FORM_PROBLEM_ID]: createCompletedResult(),
  'prob-maximo-subarreglo': createCompletedResult(),
  'prob-dos-sumas': createCompletedResult(),
  'prob-palindromo': createCompletedResult(),
  'prob-contar-vocales': createCompletedResult(),
  'prob-fibonacci': createCompletedResult(),
  'prob-ordenar-lista': createCompletedResult(),
  'prob-parentesis': createCompletedResult(),
  'prob-mcd': createCompletedResult(),
  'prob-criba-primos': createCompletedResult(),
  'prob-ruta-minima-cuadricula': createCompletedResult(),
  'prob-subsecuencia-creciente': createCompletedResult(),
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
const SUMA_INPUTS: InputDimension[] = [
  {
    symbol: 'n',
    description: 'longitud del arreglo de entrada',
    representation: 'n = len(arr)',
  },
];

const sumaComplexity = (
  best: string,
  worst: string,
  space: string,
  dominantOperation: string,
): BlockComplexityProfile => ({
  timeBest: best,
  timeAverage: worst,
  timeWorst: worst,
  space,
  dominantOperation,
  inputs: SUMA_INPUTS,
});

const MOCK_SUMA_BLOCKS: CodeBlockAnalysis[] = [
  {
    blockId: 'bloque-solve',
    label: 'Líneas 1 a 6 · función completa',
    startLine: 1,
    endLine: 6,
    source: `def solve(arr: list[int]) -> int:
    total = 0
    for x in arr:
        if x % 2 == 0:
            total += x
    return total`,
    iterations: { value: 10000, unit: 'ops', provenance: 'OBSERVADO' },
    inclusiveTime: { value: 2, unit: 'ms', provenance: 'OBSERVADO' },
    exclusiveTime: { value: 0.1, unit: 'ms', provenance: 'ESTIMADO' },
    memoryPeak: { value: 0.4, unit: 'MiB', provenance: 'OBSERVADO' },
    complexity: sumaComplexity('Θ(n)', 'Θ(n)', 'Θ(1)', 'recorrido completo del arreglo'),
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
    label: 'Líneas 3 a 5 · ciclo for',
    startLine: 3,
    endLine: 5,
    source: `    for x in arr:
        if x % 2 == 0:
            total += x`,
    iterations: { value: 10000, unit: 'ops', provenance: 'OBSERVADO' },
    inclusiveTime: { value: 1.8, unit: 'ms', provenance: 'OBSERVADO' },
    exclusiveTime: { value: 0.9, unit: 'ms', provenance: 'ESTIMADO' },
    complexity: sumaComplexity('Θ(n)', 'Θ(n)', 'Θ(1)', 'una iteración por elemento'),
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
    label: 'Líneas 4 a 5 · rama condicional',
    startLine: 4,
    endLine: 5,
    source: `        if x % 2 == 0:
            total += x`,
    iterations: { value: 5000, unit: 'ops', provenance: 'ESTIMADO' },
    inclusiveTime: { value: 0.9, unit: 'ms', provenance: 'OBSERVADO' },
    exclusiveTime: { value: 0.4, unit: 'ms', provenance: 'ESTIMADO' },
    complexity: sumaComplexity(
      'Θ(1)',
      'Θ(n)',
      'Θ(1)',
      'evaluar la paridad de cada elemento',
    ),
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
    label: 'Línea 6 · retorno',
    startLine: 6,
    endLine: 6,
    source: '    return total',
    iterations: { value: 1, unit: 'ops', provenance: 'OBSERVADO' },
    inclusiveTime: { value: 0.02, unit: 'ms', provenance: 'OBSERVADO' },
    exclusiveTime: { value: 0.02, unit: 'ms', provenance: 'OBSERVADO' },
    complexity: sumaComplexity('Θ(1)', 'Θ(1)', 'Θ(1)', 'devolver el acumulador'),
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
    label: 'Líneas 4 a 11 · ciclo while',
    startLine: 4,
    endLine: 11,
    isCompatible: false,
    incompatibilityReason:
      'El profiling no se completó; no hay métricas observadas ni derivación para este bloque.',
  },
  {
    blockId: 'bloque-if',
    label: 'Líneas 6 a 11 · ramas if / elif / else',
    startLine: 6,
    endLine: 11,
    isCompatible: false,
    incompatibilityReason:
      'El modelado se omitió porque depende del resultado del profiling.',
  },
];

const RUTA_INPUTS: InputDimension[] = [
  {
    symbol: 'n',
    description: 'número de filas de la cuadrícula',
    representation: 'n = len(grid)',
  },
  {
    symbol: 'm',
    description: 'número de columnas de la cuadrícula',
    representation: 'm = len(grid[0])',
  },
];

const rutaComplexity = (
  timeBest: string,
  timeWorst: string,
  space: string,
  dominantOperation: string,
): BlockComplexityProfile => ({
  timeBest,
  timeAverage: timeWorst,
  timeWorst,
  space,
  dominantOperation,
  inputs: RUTA_INPUTS,
});

// The long grid problem is intentionally split by source lines so the block
// panel exercises the multi-block analysis required by the project.
const MOCK_RUTA_MINIMA_BLOCKS: CodeBlockAnalysis[] = [
  {
    blockId: 'ruta-lineas-1-3',
    label: 'Líneas 1 a 3 · firma y dimensiones',
    startLine: 1,
    endLine: 3,
    source: `def solve(grid: list[list[int]]) -> list[tuple[int, int]]:
    filas = len(grid)
    columnas = len(grid[0])`,
    iterations: { value: 1, unit: 'ops', provenance: 'OBSERVADO' },
    inclusiveTime: { value: 0.01, unit: 'ms', provenance: 'OBSERVADO' },
    exclusiveTime: { value: 0.01, unit: 'ms', provenance: 'OBSERVADO' },
    memoryPeak: { value: 0.01, unit: 'MiB', provenance: 'OBSERVADO' },
    isCompatible: true,
    complexity: rutaComplexity('Θ(1)', 'Θ(1)', 'Θ(1)', 'lectura de dimensiones'),
    derivation: {
      expressionLatex: 'T(n,m) = c_1',
      simplifiedLatex: 'T(n,m) = \\Theta(1)',
      asymptoticClass: 'Θ(1)',
      assumptions: ['len sobre una lista tiene costo constante.'],
      limitations: ['No incluye el costo de materializar la cuadrícula de entrada.'],
      provenance: 'DERIVADO',
    },
  },
  {
    blockId: 'ruta-lineas-4-5',
    label: 'Líneas 4 a 5 · tabla DP y caso base',
    startLine: 4,
    endLine: 5,
    source: `    dp = [[0] * columnas for _ in range(filas)]
    dp[0][0] = grid[0][0]`,
    iterations: { value: 2001, unit: 'ops', provenance: 'OBSERVADO' },
    inclusiveTime: { value: 0.36, unit: 'ms', provenance: 'OBSERVADO' },
    exclusiveTime: { value: 0.36, unit: 'ms', provenance: 'ESTIMADO' },
    memoryPeak: { value: 0.9, unit: 'MiB', provenance: 'OBSERVADO' },
    isCompatible: true,
    complexity: rutaComplexity(
      'Θ(n·m)',
      'Θ(n·m)',
      'Θ(n·m)',
      'reservar la tabla dp',
    ),
    derivation: {
      expressionLatex: 'M(n,m) = c \\cdot n \\cdot m',
      simplifiedLatex: 'M(n,m) = \\Theta(n \\cdot m)',
      asymptoticClass: 'Θ(n·m)',
      assumptions: ['Cada celda de dp ocupa espacio constante.'],
      limitations: ['El modelo no distingue el overhead del intérprete.'],
      provenance: 'DERIVADO',
    },
  },
  {
    blockId: 'ruta-lineas-6-7',
    label: 'Líneas 6 a 7 · primera columna',
    startLine: 6,
    endLine: 7,
    source: `    for i in range(1, filas):
        dp[i][0] = dp[i - 1][0] + grid[i][0]`,
    iterations: { value: 49, unit: 'ops', provenance: 'OBSERVADO' },
    inclusiveTime: { value: 0.05, unit: 'ms', provenance: 'OBSERVADO' },
    exclusiveTime: { value: 0.03, unit: 'ms', provenance: 'ESTIMADO' },
    memoryPeak: { value: 0.9, unit: 'MiB', provenance: 'OBSERVADO' },
    isCompatible: true,
    complexity: rutaComplexity('Θ(n)', 'Θ(n)', 'Θ(1)', 'suma sobre la primera columna'),
    derivation: {
      expressionLatex: 'T(n) = \\sum_{i=1}^{n-1} c',
      simplifiedLatex: 'T(n) = \\Theta(n)',
      asymptoticClass: 'Θ(n)',
      assumptions: ['El ciclo recorre n - 1 filas.'],
      limitations: ['No contempla columnas adicionales.'],
      provenance: 'DERIVADO',
    },
  },
  {
    blockId: 'ruta-lineas-8-9',
    label: 'Líneas 8 a 9 · primera fila',
    startLine: 8,
    endLine: 9,
    source: `    for j in range(1, columnas):
        dp[0][j] = dp[0][j - 1] + grid[0][j]`,
    iterations: { value: 39, unit: 'ops', provenance: 'OBSERVADO' },
    inclusiveTime: { value: 0.04, unit: 'ms', provenance: 'OBSERVADO' },
    exclusiveTime: { value: 0.02, unit: 'ms', provenance: 'ESTIMADO' },
    memoryPeak: { value: 0.9, unit: 'MiB', provenance: 'OBSERVADO' },
    isCompatible: true,
    complexity: rutaComplexity('Θ(m)', 'Θ(m)', 'Θ(1)', 'suma sobre la primera fila'),
    derivation: {
      expressionLatex: 'T(m) = \\sum_{j=1}^{m-1} c',
      simplifiedLatex: 'T(m) = \\Theta(m)',
      asymptoticClass: 'Θ(m)',
      assumptions: ['El ciclo recorre m - 1 columnas.'],
      limitations: ['No contempla filas adicionales.'],
      provenance: 'DERIVADO',
    },
  },
  {
    blockId: 'ruta-lineas-10-14',
    label: 'Líneas 10 a 14 · llenado de la tabla DP',
    startLine: 10,
    endLine: 14,
    source: `    for i in range(1, filas):
        for j in range(1, columnas):
            desde_arriba = dp[i - 1][j]
            desde_izquierda = dp[i][j - 1]
            dp[i][j] = grid[i][j] + min(desde_arriba, desde_izquierda)`,
    iterations: { value: 1911, unit: 'ops', provenance: 'OBSERVADO' },
    inclusiveTime: { value: 1.85, unit: 'ms', provenance: 'OBSERVADO' },
    exclusiveTime: { value: 1.12, unit: 'ms', provenance: 'ESTIMADO' },
    memoryPeak: { value: 0.9, unit: 'MiB', provenance: 'OBSERVADO' },
    isCompatible: true,
    complexity: rutaComplexity(
      'Θ(n·m)',
      'Θ(n·m)',
      'Θ(1)',
      'min entre dos celdas por cada celda interior',
    ),
    derivation: {
      expressionLatex:
        'T(n,m) = \\sum_{i=1}^{n-1} \\sum_{j=1}^{m-1} c',
      simplifiedLatex: 'T(n,m) = \\Theta(n \\cdot m)',
      asymptoticClass: 'Θ(n·m)',
      assumptions: [
        'Cada celda interior ejecuta un número constante de operaciones.',
        'min y la indexación tienen costo constante.',
      ],
      limitations: [
        'No modela diferencias de localidad de caché en matrices grandes.',
      ],
      provenance: 'DERIVADO',
    },
  },
  {
    blockId: 'ruta-lineas-15-16',
    label: 'Líneas 15 a 16 · inicialización de la ruta',
    startLine: 15,
    endLine: 16,
    source: `    ruta = []
    i, j = filas - 1, columnas - 1`,
    iterations: { value: 1, unit: 'ops', provenance: 'OBSERVADO' },
    inclusiveTime: { value: 0.01, unit: 'ms', provenance: 'OBSERVADO' },
    exclusiveTime: { value: 0.01, unit: 'ms', provenance: 'OBSERVADO' },
    memoryPeak: { value: 0.01, unit: 'MiB', provenance: 'OBSERVADO' },
    isCompatible: true,
    complexity: rutaComplexity('Θ(1)', 'Θ(1)', 'Θ(1)', 'asignación de índices'),
    derivation: {
      expressionLatex: 'T(n,m) = c_1',
      simplifiedLatex: 'T(n,m) = \\Theta(1)',
      asymptoticClass: 'Θ(1)',
      assumptions: ['Crear una lista vacía tiene costo constante.'],
      limitations: ['No incluye el crecimiento posterior de la lista.'],
      provenance: 'DERIVADO',
    },
  },
  {
    blockId: 'ruta-lineas-17-26',
    label: 'Líneas 17 a 26 · reconstrucción de la ruta',
    startLine: 17,
    endLine: 26,
    source: `    while i > 0 or j > 0:
        ruta.append((i, j))
        if i == 0:
            j -= 1
        elif j == 0:
            i -= 1
        elif dp[i - 1][j] < dp[i][j - 1]:
            i -= 1
        else:
            j -= 1`,
    iterations: { value: 88, unit: 'ops', provenance: 'OBSERVADO' },
    inclusiveTime: { value: 0.1, unit: 'ms', provenance: 'OBSERVADO' },
    exclusiveTime: { value: 0.06, unit: 'ms', provenance: 'ESTIMADO' },
    memoryPeak: { value: 0.02, unit: 'MiB', provenance: 'OBSERVADO' },
    isCompatible: true,
    complexity: rutaComplexity(
      'Θ(n+m)',
      'Θ(n+m)',
      'Θ(n+m)',
      'decremento de fila o columna por iteración',
    ),
    derivation: {
      expressionLatex: 'T(n,m) = \\Theta(n + m)',
      simplifiedLatex: 'T(n,m) = \\Theta(n + m)',
      asymptoticClass: 'Θ(n+m)',
      assumptions: ['Cada iteración reduce i o j en una unidad.'],
      limitations: ['La ruta almacenada ocupa Θ(n + m) en el peor caso.'],
      provenance: 'DERIVADO',
    },
  },
  {
    blockId: 'ruta-lineas-27-29',
    label: 'Líneas 27 a 29 · cierre y retorno',
    startLine: 27,
    endLine: 29,
    source: `    ruta.append((0, 0))
    ruta.reverse()
    return ruta`,
    iterations: { value: 89, unit: 'ops', provenance: 'OBSERVADO' },
    inclusiveTime: { value: 0.03, unit: 'ms', provenance: 'OBSERVADO' },
    exclusiveTime: { value: 0.02, unit: 'ms', provenance: 'ESTIMADO' },
    memoryPeak: { value: 0.02, unit: 'MiB', provenance: 'OBSERVADO' },
    isCompatible: true,
    complexity: rutaComplexity(
      'Θ(n+m)',
      'Θ(n+m)',
      'Θ(n+m)',
      'invertir la ruta reconstruida',
    ),
    derivation: {
      expressionLatex: 'T(n,m) = \\Theta(n + m)',
      simplifiedLatex: 'T(n,m) = \\Theta(n + m)',
      asymptoticClass: 'Θ(n+m)',
      assumptions: ['reverse recorre la lista una sola vez.'],
      limitations: ['No incluye el costo de imprimir la ruta.'],
      provenance: 'DERIVADO',
    },
  },
];

const MOCK_GENERIC_BLOCKS: CodeBlockAnalysis[] = [
  {
    ...MOCK_SUMA_BLOCKS[0],
    blockId: 'bloque-codigo',
    label: 'Líneas 1 a 12 · código completo',
    startLine: 1,
    endLine: 12,
    source: undefined,
    complexity: {
      timeBest: 'depende del código',
      timeAverage: 'depende del código',
      timeWorst: 'depende del código',
      space: 'depende del código',
      dominantOperation: 'estructura dominante del programa',
      inputs: [
        {
          symbol: 'n',
          description: 'tamaño de la entrada declarada por el usuario',
          representation: 'n = tamaño de la entrada',
        },
      ],
    },
  },
];

export const MOCK_BLOCK_ANALYSIS_BY_PROBLEM: Record<
  string,
  CodeBlockAnalysis[]
> = {
  'prob-suma-pares': MOCK_SUMA_BLOCKS,
  'prob-busqueda-binaria': MOCK_BUSQUEDA_BLOCKS_INCOMPLETE,
  [FREE_FORM_PROBLEM_ID]: MOCK_GENERIC_BLOCKS,
  'prob-maximo-subarreglo': MOCK_GENERIC_BLOCKS,
  'prob-dos-sumas': MOCK_GENERIC_BLOCKS,
  'prob-palindromo': MOCK_GENERIC_BLOCKS,
  'prob-contar-vocales': MOCK_GENERIC_BLOCKS,
  'prob-fibonacci': MOCK_GENERIC_BLOCKS,
  'prob-ordenar-lista': MOCK_GENERIC_BLOCKS,
  'prob-parentesis': MOCK_GENERIC_BLOCKS,
  'prob-mcd': MOCK_GENERIC_BLOCKS,
  'prob-criba-primos': MOCK_GENERIC_BLOCKS,
  'prob-ruta-minima-cuadricula': MOCK_RUTA_MINIMA_BLOCKS,
  'prob-subsecuencia-creciente': MOCK_GENERIC_BLOCKS,
};

// SUPUESTO PROVISIONAL: reporte de crecimiento simulado para F04. La forma real
// de los puntos, curvas y sugerencias llegará con B01/E04/M03.
const MOCK_SUMA_GROWTH_REPORT: GrowthReportResponse = {
  jobId: 'job_simulado',
  inputFamily: 'n (longitud de la lista)',
  inputDimensions: SUMA_INPUTS,
  selectedComplexityFamily: 'Θ(n)',
  timeComplexity: {
    best: 'Θ(1)',
    average: 'Θ(n)',
    worst: 'Θ(n)',
  },
  spaceComplexity: 'Θ(1)',
  dominantOperation: 'comparación de paridad y suma acumulada',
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

const MOCK_GENERIC_GROWTH_REPORT: GrowthReportResponse = {
  ...MOCK_SUMA_GROWTH_REPORT,
  inputFamily: 'n (trabajo observado en el código)',
  timeComplexity: {
    best: 'depende del código',
    average: 'depende del código',
    worst: 'depende del código',
  },
  spaceComplexity: 'depende del código',
  dominantOperation: 'estructura dominante del programa',
  aiSuggestions: [
    {
      id: 'sugerencia-libre-iteracion',
      title: 'Prueba variantes del código',
      explanation:
        'Puedes comparar distintas implementaciones en el mismo editor para observar cómo cambia el perfil.',
      suggestedCode:
        'def main():\n    numeros = list(range(1000))\n    print(sum(numeros))',
      targetLines: { startLine: 5, endLine: 7 },
      provenance: 'SUGERIDO_IA',
    },
  ],
};

const MOCK_RUTA_GROWTH_REPORT: GrowthReportResponse = {
  ...MOCK_GENERIC_GROWTH_REPORT,
  inputFamily: 'n × m (filas × columnas de la cuadrícula)',
  inputDimensions: RUTA_INPUTS,
  selectedComplexityFamily: 'Θ(n·m)',
  timeComplexity: {
    best: 'Θ(n·m)',
    average: 'Θ(n·m)',
    worst: 'Θ(n·m)',
  },
  spaceComplexity: 'Θ(n·m)',
  dominantOperation: 'min(dp[i-1][j], dp[i][j-1]) por celda interior',
  aiSuggestions: [
    {
      id: 'ruta-sugerencia-espacio',
      title: 'Reducir la tabla DP a una fila',
      explanation:
        'La recurrencia solo necesita la fila anterior y la celda actual, así que puedes bajar el espacio de Θ(n·m) a Θ(m).',
      suggestedCode:
        'fila = [0] * m\nfor i in range(n):\n    for j in range(m):\n        ...',
      targetLines: { startLine: 4, endLine: 14 },
      provenance: 'SUGERIDO_IA',
    },
  ],
};

export const MOCK_GROWTH_REPORT_BY_PROBLEM: Record<
  string,
  GrowthReportResponse
> = {
  'prob-suma-pares': MOCK_SUMA_GROWTH_REPORT,
  'prob-busqueda-binaria': MOCK_BUSQUEDA_GROWTH_REPORT,
  [FREE_FORM_PROBLEM_ID]: MOCK_GENERIC_GROWTH_REPORT,
  'prob-maximo-subarreglo': MOCK_GENERIC_GROWTH_REPORT,
  'prob-dos-sumas': MOCK_GENERIC_GROWTH_REPORT,
  'prob-palindromo': MOCK_GENERIC_GROWTH_REPORT,
  'prob-contar-vocales': MOCK_GENERIC_GROWTH_REPORT,
  'prob-fibonacci': MOCK_GENERIC_GROWTH_REPORT,
  'prob-ordenar-lista': MOCK_GENERIC_GROWTH_REPORT,
  'prob-parentesis': MOCK_GENERIC_GROWTH_REPORT,
  'prob-mcd': MOCK_GENERIC_GROWTH_REPORT,
  'prob-criba-primos': MOCK_GENERIC_GROWTH_REPORT,
  'prob-ruta-minima-cuadricula': MOCK_RUTA_GROWTH_REPORT,
  'prob-subsecuencia-creciente': MOCK_GENERIC_GROWTH_REPORT,
};

export const MOCK_GROWTH_ERROR_REPORT: GrowthReportResponse =
  MOCK_ERROR_GROWTH_REPORT;