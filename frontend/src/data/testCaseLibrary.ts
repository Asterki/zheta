import type { PythonTestCase, PythonValue } from "@shared";

export const TEST_CASES_PER_EXERCISE = 120;

type Rng = {
  int: (min: number, max: number) => number;
  value: <T>(items: readonly T[]) => T;
};

const createRng = (seed: number): Rng => {
  let state = seed >>> 0;

  const next = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state;
  };

  const value = <T,>(items: readonly T[]): T => items[next() % items.length] as T;

  return {
    int: (min, max) => min + (next() % (max - min + 1)),
    value,
  };
};

const caseOf = (name: string, args: PythonValue[], expectedOutput: PythonValue): PythonTestCase => ({
  name,
  args,
  expectedOutput,
});

const fib = (n: number): number => {
  let previous = 0;
  let current = 1;
  for (let i = 0; i < n; i += 1) {
    [previous, current] = [current, previous + current];
  }
  return previous;
};

const gcd = (a: number, b: number): number => {
  let left = a;
  let right = b;
  while (right !== 0) {
    [left, right] = [right, left % right];
  }
  return left;
};

const primesUpTo = (n: number): number[] => {
  if (n < 2) return [];
  const isPrime = Array.from({ length: n + 1 }, () => true);
  isPrime[0] = false;
  isPrime[1] = false;
  for (let i = 2; i * i <= n; i += 1) {
    if (!isPrime[i]) continue;
    for (let multiple = i * i; multiple <= n; multiple += i) {
      isPrime[multiple] = false;
    }
  }
  return isPrime.flatMap((prime, value) => (prime ? [value] : []));
};

const isBalanced = (text: string): boolean => {
  const pairs: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
  const stack: string[] = [];
  for (const character of text) {
    if (character === "(" || character === "[" || character === "{") {
      stack.push(character);
      continue;
    }
    if (character in pairs) {
      if (stack.pop() !== pairs[character]) return false;
    }
  }
  return stack.length === 0;
};

const normalizePalindrome = (text: string): string =>
  [...text.toLowerCase()].filter((character) => /[a-z0-9]/.test(character)).join("");

const countVowels = (text: string): number =>
  [...text.toLowerCase()].filter((character) => "aeiou".includes(character)).length;

const maxSubarray = (nums: number[]): number => {
  let best = nums[0] ?? 0;
  let current = best;
  for (const value of nums.slice(1)) {
    current = Math.max(value, current + value);
    best = Math.max(best, current);
  }
  return best;
};

const twoSum = (nums: number[], target: number): number[] => {
  const seen = new Map<number, number>();
  for (const [index, value] of nums.entries()) {
    const complement = target - value;
    if (seen.has(complement)) return [seen.get(complement) as number, index];
    seen.set(value, index);
  }
  return [];
};

const countEqualPairs = (nums: number[]): number => {
  const counts = new Map<number, number>();
  for (const value of nums) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.values()].reduce((total, count) => total + (count * (count - 1)) / 2, 0);
};

const longestIncreasingSubsequence = (nums: number[]): number => {
  if (nums.length === 0) return 0;
  const lengths = Array.from({ length: nums.length }, () => 1);
  for (let i = 1; i < nums.length; i += 1) {
    for (let j = 0; j < i; j += 1) {
      if (nums[j] < nums[i]) lengths[i] = Math.max(lengths[i], lengths[j] + 1);
    }
  }
  return Math.max(...lengths);
};

const minimumPath = (grid: number[][]): number[][] => {
  const rows = grid.length;
  const columns = grid[0]?.length ?? 0;
  const dp = Array.from({ length: rows }, () => Array.from({ length: columns }, () => 0));
  dp[0][0] = grid[0][0];

  for (let i = 1; i < rows; i += 1) dp[i][0] = dp[i - 1][0] + grid[i][0];
  for (let j = 1; j < columns; j += 1) dp[0][j] = dp[0][j - 1] + grid[0][j];

  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < columns; j += 1) {
      dp[i][j] = grid[i][j] + Math.min(dp[i - 1][j], dp[i][j - 1]);
    }
  }

  const path: number[][] = [];
  let i = rows - 1;
  let j = columns - 1;
  path.push([i, j]);

  while (i > 0 || j > 0) {
    if (i === 0) {
      j -= 1;
    } else if (j === 0) {
      i -= 1;
    } else if (dp[i - 1][j] < dp[i][j - 1]) {
      i -= 1;
    } else {
      j -= 1;
    }
    path.push([i, j]);
  }

  return path.reverse();
};

const generate = (problemId: string): PythonTestCase[] => {
  const cases: PythonTestCase[] = [];
  const rng = createRng(0x5a17 + problemId.length * 31);

  switch (problemId) {
    case "prob-suma-pares": {
      for (let index = 0; index < TEST_CASES_PER_EXERCISE; index += 1) {
        const length = index === 0 ? 0 : rng.int(1, 40);
        const nums = Array.from({ length }, () => rng.int(-80, 80));
        const expected = nums.filter((value) => value % 2 === 0).reduce((sum, value) => sum + value, 0);
        cases.push(caseOf(`suma-pares-${index + 1}`, [nums], expected));
      }
      return cases;
    }

    case "prob-busqueda-binaria": {
      for (let index = 0; index < TEST_CASES_PER_EXERCISE; index += 1) {
        const length = rng.int(1, 30);
        const nums = [...new Set(Array.from({ length: length * 2 }, () => rng.int(-100, 100)))]
          .sort((left, right) => left - right)
          .slice(0, length);
        const target = index % 4 === 0 ? 101 + index : rng.value(nums);
        const expected = nums.indexOf(target);
        cases.push(caseOf(`busqueda-binaria-${index + 1}`, [nums, target], expected));
      }
      return cases;
    }

    case "prob-pares-iguales": {
      for (let index = 0; index < TEST_CASES_PER_EXERCISE; index += 1) {
        const length = rng.int(1, 25);
        const nums = Array.from({ length }, () => rng.int(0, 6));
        cases.push(caseOf(`pares-iguales-${index + 1}`, [nums], countEqualPairs(nums)));
      }
      return cases;
    }

    case "prob-maximo-subarreglo": {
      for (let index = 0; index < TEST_CASES_PER_EXERCISE; index += 1) {
        const length = rng.int(1, 30);
        const nums = Array.from({ length }, () => rng.int(-25, 25));
        cases.push(caseOf(`maximo-subarreglo-${index + 1}`, [nums], maxSubarray(nums)));
      }
      return cases;
    }

    case "prob-dos-sumas": {
      for (let index = 0; index < TEST_CASES_PER_EXERCISE; index += 1) {
        const length = rng.int(2, 20);
        const nums = Array.from({ length }, () => rng.int(-50, 50));
        const left = rng.int(0, length - 1);
        let right = rng.int(0, length - 1);
        while (right === left) right = rng.int(0, length - 1);
        const target = (nums[left] as number) + (nums[right] as number);
        cases.push(caseOf(`dos-sumas-${index + 1}`, [nums, target], twoSum(nums, target)));
      }
      return cases;
    }

    case "prob-palindromo": {
      const bases = [
        "Anita lava la tina",
        "A man, a plan, a canal: Panama",
        "Zheta",
        "No lemon, no melon",
        "¿Será verdad?",
        "Racecar",
        "La ruta natural",
        "Hello world",
        "Oso",
        "Aibofobia",
      ];
      for (let index = 0; index < TEST_CASES_PER_EXERCISE; index += 1) {
        const base = rng.value(bases);
        const text = index % 3 === 0 ? base.toUpperCase() : `${base}${index % 2 === 0 ? " " : "!"}`;
        const normalized = normalizePalindrome(text);
        cases.push(caseOf(`palindromo-${index + 1}`, [text], normalized === [...normalized].reverse().join("")));
      }
      return cases;
    }

    case "prob-contar-vocales": {
      const alphabet = "abcdefghijklmnopqrstuvwxyz   ,.!?";
      for (let index = 0; index < TEST_CASES_PER_EXERCISE; index += 1) {
        const length = rng.int(0, 40);
        const text = Array.from({ length }, () => rng.value([...alphabet])).join("");
        cases.push(caseOf(`contar-vocales-${index + 1}`, [text], countVowels(text)));
      }
      return cases;
    }

    case "prob-fibonacci": {
      for (let index = 0; index < TEST_CASES_PER_EXERCISE; index += 1) {
        const n = index < 71 ? index : rng.int(0, 70);
        cases.push(caseOf(`fibonacci-${index + 1}`, [n], fib(n)));
      }
      return cases;
    }

    case "prob-ordenar-lista": {
      for (let index = 0; index < TEST_CASES_PER_EXERCISE; index += 1) {
        const length = rng.int(0, 30);
        const nums = Array.from({ length }, () => rng.int(-100, 100));
        cases.push(caseOf(`ordenar-lista-${index + 1}`, [nums], [...nums].sort((left, right) => left - right)));
      }
      return cases;
    }

    case "prob-parentesis": {
      const brackets = ["(", ")", "[", "]", "{", "}"];
      const bases = ["", "()", "([{}])", "([)]", "((()))", "{[()]}", "(((]", "{}[]()"];
      for (let index = 0; index < TEST_CASES_PER_EXERCISE; index += 1) {
        const text =
          index < bases.length
            ? (bases[index] as string)
            : Array.from({ length: rng.int(0, 12) }, () => rng.value(brackets)).join("");
        cases.push(caseOf(`parentesis-${index + 1}`, [text], isBalanced(text)));
      }
      return cases;
    }

    case "prob-mcd": {
      for (let index = 0; index < TEST_CASES_PER_EXERCISE; index += 1) {
        const a = rng.int(1, 1000);
        const b = rng.int(1, 1000);
        cases.push(caseOf(`mcd-${index + 1}`, [a, b], gcd(a, b)));
      }
      return cases;
    }

    case "prob-criba-primos": {
      for (let index = 0; index < TEST_CASES_PER_EXERCISE; index += 1) {
        const n = index === 0 ? 0 : index === 1 ? 1 : rng.int(2, 250);
        cases.push(caseOf(`criba-primos-${index + 1}`, [n], primesUpTo(n)));
      }
      return cases;
    }

    case "prob-ruta-minima-cuadricula": {
      for (let index = 0; index < TEST_CASES_PER_EXERCISE; index += 1) {
        const rows = rng.int(1, 6);
        const columns = rng.int(1, 6);
        const grid = Array.from({ length: rows }, () =>
          Array.from({ length: columns }, () => rng.int(0, 20)),
        );
        cases.push(caseOf(`ruta-minima-${index + 1}`, [grid], minimumPath(grid)));
      }
      return cases;
    }

    case "prob-subsecuencia-creciente": {
      for (let index = 0; index < TEST_CASES_PER_EXERCISE; index += 1) {
        const length = rng.int(0, 20);
        const nums = Array.from({ length }, () => rng.int(-20, 20));
        cases.push(caseOf(`subsecuencia-${index + 1}`, [nums], longestIncreasingSubsequence(nums)));
      }
      return cases;
    }

    default:
      return [];
  }
};

const cache = new Map<string, PythonTestCase[]>();

export const getExerciseTestCases = (problemId: string): PythonTestCase[] => {
  const cached = cache.get(problemId);
  if (cached) return cached;

  const generated = generate(problemId);
  cache.set(problemId, generated);
  return generated;
};
