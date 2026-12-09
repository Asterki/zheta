import unittest

import sympy as sp

from math_analyzer import MathAnalyzer


def analyze(code: str, function_name: str | None = None) -> dict:
    analyzer = MathAnalyzer(
        source=code,
        function_name=function_name,
        problem_family=None,
        provided_inputs=None,
    )
    return analyzer.analyze()


def expression_of(expression: str, symbols: dict[str, sp.Symbol]) -> sp.Expr:
    return sp.sympify(expression, locals=symbols)


class MathAnalyzerTest(unittest.TestCase):
    def test_triangular_loop_is_exactly_n_times_n_minus_one_over_two(self) -> None:
        result = analyze(
            "def triangular(n):\n"
            "    for i in range(n - 1):\n"
            "        for j in range(i + 1, n):\n"
            "            x = 1\n",
            "triangular",
        )
        n = sp.Symbol("n", integer=True, nonnegative=True)
        outer = next(
            block
            for block in result["blocks"]
            if block["kind"] == "for_loop" and "range(n - 1)" in block["label"]
        )

        self.assertEqual(result["resultKind"], "exact")
        self.assertEqual(
            sp.simplify(
                expression_of(result["exactExpression"], {"n": n}) - n * (n - 1) / 2
            ),
            0,
        )
        self.assertEqual(
            sp.simplify(
                expression_of(outer["simplifiedExpression"], {"n": n}) - n * (n - 1) / 2
            ),
            0,
        )
        self.assertEqual(result["asymptoticUpperBound"], "O(n**2)")

    def test_constant_nested_bound_keeps_linear_growth(self) -> None:
        result = analyze(
            "def f(n):\n"
            "    for i in range(n):\n"
            "        for j in range(5):\n"
            "            x = 1\n",
            "f",
        )
        n = sp.Symbol("n", integer=True, nonnegative=True)

        self.assertEqual(result["resultKind"], "exact")
        self.assertEqual(
            sp.simplify(expression_of(result["exactExpression"], {"n": n}) - 5 * n),
            0,
        )
        self.assertEqual(result["asymptoticUpperBound"], "O(n)")
        self.assertNotIn("n**2", result["asymptoticUpperBound"] or "")

    def test_constant_empty_range_costs_zero(self) -> None:
        result = analyze(
            "def empty(n):\n"
            "    for i in range(5, 2):\n"
            "        x = 1\n",
            "empty",
        )

        self.assertEqual(result["resultKind"], "exact")
        self.assertEqual(expression_of(result["exactExpression"], {}), 0)

    def test_blocks_expose_parent_child_links_and_source_spans(self) -> None:
        result = analyze(
            "def triangular(n):\n"
            "    for i in range(n - 1):\n"
            "        for j in range(i + 1, n):\n"
            "            x = 1\n",
            "triangular",
        )
        blocks = {block["blockId"]: block for block in result["blocks"]}
        module = blocks[result["rootBlockId"]]
        function = blocks[module["childrenIds"][0]]
        outer = next(block for block in result["blocks"] if block["kind"] == "for_loop")

        self.assertEqual(module["parentId"], None)
        self.assertEqual(function["parentId"], module["blockId"])
        sequence = blocks[function["childrenIds"][0]]
        self.assertIn(outer["blockId"], sequence["childrenIds"])
        self.assertEqual(outer["sourceSpan"]["startLine"], 2)
        self.assertEqual(outer["sourceSpan"]["endLine"], 4)
        self.assertEqual(outer["sourceSpan"]["startCol"], 4)
        self.assertGreater(len(function["childrenIds"]), 0)

    def test_loop_bound_mutation_marks_analysis_unknown(self) -> None:
        result = analyze(
            "def bad(n):\n"
            "    for i in range(n):\n"
            "        n = n + 1\n"
            "        x = 1\n",
            "bad",
        )

        self.assertEqual(result["resultKind"], "unknown")
        self.assertIsNone(result["exactExpression"])
        self.assertTrue(
            any(
                item["reason"] == "loop_bound_mutated"
                for item in result["unsupportedConstructs"]
            )
        )
        diagnostic = next(
            item
            for item in result["unsupportedConstructs"]
            if item["reason"] == "loop_bound_mutated"
        )
        self.assertEqual(diagnostic["sourceSpan"]["startLine"], 2)
        self.assertTrue(diagnostic["blockId"].startswith("blk:for_loop:"))

    def test_dynamic_call_is_rejected(self) -> None:
        result = analyze(
            "def unsafe(n):\n"
            "    eval('1')\n",
            "unsafe",
        )

        self.assertEqual(result["resultKind"], "unknown")
        self.assertTrue(
            any(
                item["reason"] == "dynamic_construct"
                for item in result["unsupportedConstructs"]
            )
        )

    def test_collection_loop_uses_the_collection_length_not_a_constant(self) -> None:
        result = analyze(
            "def scan(arr):\n"
            "    total = 0\n"
            "    for value in arr:\n"
            "        total += value\n"
            "    return total\n",
            "scan",
        )

        self.assertEqual(result["asymptoticUpperBound"], "O(len_arr)")
        self.assertEqual(result["memoryExpression"], "0")
        self.assertEqual(result["asymptoticSpaceBound"], "O(1)")
        self.assertTrue(any(item["symbol"] == "len_arr" for item in result["inputParameters"]))
        self.assertNotIn("O(1)", result["asymptoticUpperBound"] or "")

    def test_matrix_dp_derives_quadratic_time_and_linear_space(self) -> None:
        result = analyze(
            "def solve(grid):\n"
            "    filas = len(grid)\n"
            "    columnas = len(grid[0])\n"
            "    dp = [[0] * columnas for _ in range(filas)]\n"
            "    for i in range(1, filas):\n"
            "        for j in range(1, columnas):\n"
            "            dp[i][j] = grid[i][j] + min(dp[i-1][j], dp[i][j-1])\n"
            "    return dp\n",
            "solve",
        )
        symbols = {
            "len_grid": sp.Symbol("len_grid", integer=True, nonnegative=True),
            "len_grid_0": sp.Symbol("len_grid_0", integer=True, nonnegative=True),
        }

        self.assertEqual(result["resultKind"], "exact")
        self.assertEqual(result["asymptoticUpperBound"], "O(len_grid*len_grid_0)")
        self.assertEqual(result["asymptoticSpaceBound"], "O(len_grid*len_grid_0)")
        self.assertEqual(result["unsupportedConstructs"], [])
        self.assertNotEqual(result["memoryExpression"], "0")
        self.assertEqual(
            sp.simplify(
                expression_of(result["exactExpression"], symbols)
                - 6 * symbols["len_grid"] * symbols["len_grid_0"]
                + 4 * symbols["len_grid"]
                + 5 * symbols["len_grid_0"]
                - 11
            ),
            0,
        )

    def test_fresh_list_allocation_contributes_linear_space(self) -> None:
        result = analyze(
            "def build(n):\n"
            "    values = [0] * n\n"
            "    for i in range(n):\n"
            "        values[i] = i\n"
            "    return values\n",
            "build",
        )

        self.assertEqual(result["resultKind"], "exact")
        self.assertEqual(result["asymptoticUpperBound"], "O(n)")
        self.assertEqual(result["asymptoticSpaceBound"], "O(n)")
        self.assertNotEqual(result["memoryExpression"], "0")
        self.assertNotIn("O(1)", result["asymptoticSpaceBound"] or "")

    def test_sequential_loops_add_their_costs(self) -> None:
        result = analyze(
            "def sequential(n, m):\n"
            "    for i in range(n):\n"
            "        x = 1\n"
            "    for j in range(m):\n"
            "        y = 1\n",
            "sequential",
        )
        n, m = sp.symbols("n m", integer=True, nonnegative=True)

        self.assertEqual(result["resultKind"], "exact")
        self.assertEqual(
            sp.simplify(
                expression_of(result["exactExpression"], {"n": n, "m": m}) - (n + m)
            ),
            0,
        )


if __name__ == "__main__":
    unittest.main()
