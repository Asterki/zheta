import type { Problem } from '../types/problem';
import { getExerciseTestCases } from './testCaseLibrary';

/**
 * Exercise library. Every entry is a self-contained statement with a Python
 * signature, starter code, restrictions, and examples. The library is the only
 * source of exercises for the selection menu; jobs are still mocked by id.
 */
const BASE_PROBLEM_LIBRARY: Problem[] = [
  {
    id: 'prob-suma-pares',
    title: 'Suma de pares',
    category: 'Arreglos',
    difficulty: 'Fácil',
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
    category: 'Búsqueda',
    difficulty: 'Media',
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
    category: 'Arreglos',
    difficulty: 'Media',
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
  {
    id: 'prob-maximo-subarreglo',
    title: 'Máximo subarreglo',
    category: 'Arreglos',
    difficulty: 'Media',
    statement:
      'Encuentra la suma máxima de un subarreglo no vacío y contiguo. La entrada puede contener números negativos.',
    signature: 'def solve(nums: list[int]) -> int',
    starterCode: `def solve(nums: list[int]) -> int:
    mejor = actual = nums[0]
    for valor in nums[1:]:
        actual = max(valor, actual + valor)
        mejor = max(mejor, actual)
    return mejor
`,
    restrictions: ['1 ≤ n ≤ 10⁵', '-10⁴ ≤ nums[i] ≤ 10⁴'],
    examples: [
      { input: '[-2, 1, -3, 4, -1, 2, 1, -5, 4]', output: '6' },
      { input: '[-5, -2, -9]', output: '-2' },
    ],
  },
  {
    id: 'prob-dos-sumas',
    title: 'Dos sumas',
    category: 'Arreglos',
    difficulty: 'Fácil',
    statement:
      'Dado un arreglo de enteros y un objetivo, devuelve los índices de dos elementos que sumen el objetivo. Puedes suponer que existe exactamente una solución.',
    signature: 'def solve(nums: list[int], target: int) -> list[int]',
    starterCode: `def solve(nums: list[int], target: int) -> list[int]:
    vistos = {}
    for indice, valor in enumerate(nums):
        complemento = target - valor
        if complemento in vistos:
            return [vistos[complemento], indice]
        vistos[valor] = indice
    return []
`,
    restrictions: ['2 ≤ n ≤ 10⁴', '-10⁹ ≤ nums[i], target ≤ 10⁹'],
    examples: [
      { input: 'nums = [2, 7, 11, 15], target = 9', output: '[0, 1]' },
      { input: 'nums = [3, 2, 4], target = 6', output: '[1, 2]' },
    ],
  },
  {
    id: 'prob-palindromo',
    title: 'Cadena palíndroma',
    category: 'Cadenas',
    difficulty: 'Fácil',
    statement:
      'Determina si una cadena es un palíndromo, ignorando mayúsculas, espacios y signos de puntuación.',
    signature: 'def solve(texto: str) -> bool',
    starterCode: `def solve(texto: str) -> bool:
    limpio = [c.lower() for c in texto if c.isalnum()]
    return limpio == limpio[::-1]
`,
    restrictions: ['0 ≤ len(texto) ≤ 2 × 10⁵', 'La cadena puede incluir espacios y puntuación'],
    examples: [
      { input: '"Anita lava la tina"', output: 'True' },
      { input: '"Zheta"', output: 'False' },
    ],
  },
  {
    id: 'prob-contar-vocales',
    title: 'Contar vocales',
    category: 'Cadenas',
    difficulty: 'Fácil',
    statement: 'Cuenta cuántas vocales contiene una cadena, sin distinguir mayúsculas de minúsculas.',
    signature: 'def solve(texto: str) -> int',
    starterCode: `def solve(texto: str) -> int:
    vocales = set("aeiou")
    return sum(1 for c in texto.lower() if c in vocales)
`,
    restrictions: ['0 ≤ len(texto) ≤ 10⁵'],
    examples: [{ input: '"Hola Mundo"', output: '4' }],
  },
  {
    id: 'prob-fibonacci',
    title: 'Fibonacci con memoización',
    category: 'Programación dinámica',
    difficulty: 'Fácil',
    statement:
      'Devuelve el n-ésimo número de Fibonacci usando memoización. La secuencia empieza con F(0) = 0 y F(1) = 1.',
    signature: 'def solve(n: int) -> int',
    starterCode: `def solve(n: int) -> int:
    memo = {0: 0, 1: 1}
    for i in range(2, n + 1):
        memo[i] = memo[i - 1] + memo[i - 2]
    return memo[n]
`,
    restrictions: ['0 ≤ n ≤ 80'],
    examples: [
      { input: '10', output: '55' },
      { input: '0', output: '0' },
    ],
  },
  {
    id: 'prob-ordenar-lista',
    title: 'Ordenar una lista',
    category: 'Ordenamiento',
    difficulty: 'Fácil',
    statement:
      'Devuelve una nueva lista con los elementos ordenados de menor a mayor sin modificar la lista original.',
    signature: 'def solve(nums: list[int]) -> list[int]',
    starterCode: `def solve(nums: list[int]) -> list[int]:
    return sorted(nums)
`,
    restrictions: ['0 ≤ n ≤ 10⁵', '-10⁹ ≤ nums[i] ≤ 10⁹'],
    examples: [{ input: '[3, 1, 4, 1, 5, 9, 2, 6]', output: '[1, 1, 2, 3, 4, 5, 6, 9]' }],
  },
  {
    id: 'prob-parentesis',
    title: 'Paréntesis balanceados',
    category: 'Pilas',
    difficulty: 'Media',
    statement:
      'Determina si una cadena compuesta por (), [] y {} está correctamente balanceada.',
    signature: 'def solve(texto: str) -> bool',
    starterCode: `def solve(texto: str) -> bool:
    parejas = {")": "(", "]": "[", "}": "{"}
    pila = []
    for c in texto:
        if c in "([{":
            pila.append(c)
        elif c in parejas:
            if not pila or pila.pop() != parejas[c]:
                return False
    return not pila
`,
    restrictions: ['0 ≤ len(texto) ≤ 10⁵', 'La cadena solo contiene paréntesis, corchetes y llaves'],
    examples: [
      { input: '"([{}])"', output: 'True' },
      { input: '"([)]"', output: 'False' },
    ],
  },
  {
    id: 'prob-mcd',
    title: 'Máximo común divisor',
    category: 'Matemáticas',
    difficulty: 'Fácil',
    statement: 'Calcula el máximo común divisor de dos enteros positivos con el algoritmo de Euclides.',
    signature: 'def solve(a: int, b: int) -> int',
    starterCode: `def solve(a: int, b: int) -> int:
    while b:
        a, b = b, a % b
    return a
`,
    restrictions: ['1 ≤ a, b ≤ 10¹⁸'],
    examples: [
      { input: '48, 18', output: '6' },
      { input: '17, 5', output: '1' },
    ],
  },
  {
    id: 'prob-criba-primos',
    title: 'Primos hasta n',
    category: 'Matemáticas',
    difficulty: 'Media',
    statement: 'Devuelve todos los números primos menores o iguales que n usando la criba de Eratóstenes.',
    signature: 'def solve(n: int) -> list[int]',
    starterCode: `def solve(n: int) -> list[int]:
    if n < 2:
        return []
    es_primo = [True] * (n + 1)
    es_primo[0] = es_primo[1] = False
    for i in range(2, int(n ** 0.5) + 1):
        if es_primo[i]:
            for multiplo in range(i * i, n + 1, i):
                es_primo[multiplo] = False
    return [i for i, primo in enumerate(es_primo) if primo]
`,
    restrictions: ['0 ≤ n ≤ 10⁶'],
    examples: [
      { input: '20', output: '[2, 3, 5, 7, 11, 13, 17, 19]' },
      { input: '1', output: '[]' },
    ],
  },
  {
    id: 'prob-ruta-minima-cuadricula',
    title: 'Ruta de mínima suma en cuadrícula',
    category: 'Programación dinámica',
    difficulty: 'Difícil',
    statement:
      'Dada una cuadrícula de enteros no negativos, encuentra una ruta desde la esquina superior izquierda hasta la inferior derecha que minimice la suma. Solo puedes moverte a la derecha o hacia abajo. Devuelve las coordenadas de la ruta elegida.',
    signature:
      'def solve(grid: list[list[int]]) -> list[tuple[int, int]]',
    starterCode: `def solve(grid: list[list[int]]) -> list[tuple[int, int]]:
    filas = len(grid)
    columnas = len(grid[0])
    dp = [[0] * columnas for _ in range(filas)]
    dp[0][0] = grid[0][0]
    for i in range(1, filas):
        dp[i][0] = dp[i - 1][0] + grid[i][0]
    for j in range(1, columnas):
        dp[0][j] = dp[0][j - 1] + grid[0][j]
    for i in range(1, filas):
        for j in range(1, columnas):
            desde_arriba = dp[i - 1][j]
            desde_izquierda = dp[i][j - 1]
            dp[i][j] = grid[i][j] + min(desde_arriba, desde_izquierda)
    ruta = []
    i, j = filas - 1, columnas - 1
    while i > 0 or j > 0:
        ruta.append((i, j))
        if i == 0:
            j -= 1
        elif j == 0:
            i -= 1
        elif dp[i - 1][j] < dp[i][j - 1]:
            i -= 1
        else:
            j -= 1
    ruta.append((0, 0))
    ruta.reverse()
    return ruta
`,
    restrictions: [
      '1 ≤ filas, columnas ≤ 500',
      '0 ≤ grid[i][j] ≤ 10⁴',
      'La ruta solo puede avanzar a la derecha o hacia abajo',
    ],
    examples: [
      {
        input: 'grid = [[1,3,1],[1,5,1],[4,2,1]]',
        output: '[(0, 0), (0, 1), (0, 2), (1, 2), (2, 2)]',
        explanation: 'La ruta suma 1 + 3 + 1 + 1 + 1 = 7.',
      },
      {
        input: 'grid = [[1,2],[1,1]]',
        output: '[(0, 0), (1, 0), (1, 1)]',
      },
    ],
  },
  {
    id: 'prob-subsecuencia-creciente',
    title: 'Subsecuencia creciente más larga',
    category: 'Programación dinámica',
    difficulty: 'Difícil',
    statement:
      'Devuelve la longitud de la subsecuencia estrictamente creciente más larga. La subsecuencia no necesita ser contigua.',
    signature: 'def solve(nums: list[int]) -> int',
    starterCode: `def solve(nums: list[int]) -> int:
    if not nums:
        return 0
    largos = [1] * len(nums)
    for i in range(1, len(nums)):
        for j in range(i):
            if nums[j] < nums[i]:
                largos[i] = max(largos[i], largos[j] + 1)
    return max(largos)
`,
    restrictions: ['0 ≤ n ≤ 2 × 10³', '-10⁹ ≤ nums[i] ≤ 10⁹'],
    examples: [
      { input: '[10, 9, 2, 5, 3, 7, 101, 18]', output: '4' },
      { input: '[7, 7, 7, 7]', output: '1' },
    ],
  },
];

export const PROBLEM_LIBRARY: Problem[] = BASE_PROBLEM_LIBRARY.map((problem) => ({
  ...problem,
  testCases: getExerciseTestCases(problem.id),
}));

export const FREE_FORM_PROBLEM_ID = 'free-form';

export const FREE_FORM_STARTER_CODE = `# Modo libre: escribe cualquier código de Python.
# No hay firma ni pruebas de ejercicio obligatorias; el análisis se aplica
# al código que escribas.

def main():
    numeros = [3, 1, 4, 1, 5, 9, 2, 6]
    print(sum(numeros))


if __name__ == "__main__":
    main()
`;

export const FREE_FORM_PROBLEM: Problem = {
  id: FREE_FORM_PROBLEM_ID,
  title: 'Código libre',
  category: 'Modo libre',
  isFreeForm: true,
  statement:
    'Escribe el código Python que quieras analizar. Este modo no impone una firma, restricciones ni pruebas de un ejercicio concreto.',
  signature: '',
  starterCode: FREE_FORM_STARTER_CODE,
  restrictions: [],
  examples: [],
};

export const getProblemById = (id: string): Problem | null => {
  if (id === FREE_FORM_PROBLEM_ID) {
    return FREE_FORM_PROBLEM;
  }

  return PROBLEM_LIBRARY.find((problem) => problem.id === id) ?? null;
};
