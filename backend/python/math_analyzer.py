"""Symbolic abstract-work analyzer for a documented subset of Python.

The analyzer reads a JSON request from stdin and writes a JSON result to stdout.
It never executes the submitted program: all costs are derived from the AST and
simplified with SymPy.
"""

from __future__ import annotations

import ast
import json
import sys
import time
import traceback
from dataclasses import dataclass, field
from typing import Any, Iterable

import sympy as sp

MAX_BLOCKS = 5_000

DYNAMIC_CALLS = {
    "eval",
    "exec",
    "compile",
    "getattr",
    "setattr",
    "delattr",
    "globals",
    "locals",
    "vars",
    "__import__",
}

COLLECTION_BUILTINS = {"len", "sum", "min", "max", "sorted", "set", "list", "tuple", "dict", "frozenset"}
NUMERIC_BUILTINS = {"abs", "int", "float", "bool", "round"}
DYNAMIC_SYNTAX = (
    ast.ListComp,
    ast.SetComp,
    ast.DictComp,
    ast.GeneratorExp,
    ast.Lambda,
)

BASE_ASSUMPTIONS = [
    "El costo se expresa como operaciones elementales adimensionales (modelo RAM).",
    "Las variables de tamaño se asumen enteras y no negativas.",
    "Los costos de control de ciclo se imputan a las operaciones del cuerpo.",
]


class UnsupportedExpression(Exception):
    def __init__(self, reason: str, detail: str) -> None:
        super().__init__(detail)
        self.reason = reason
        self.detail = detail


@dataclass
class Cost:
    worst: sp.Expr = sp.Integer(0)
    best: sp.Expr = sp.Integer(0)
    space: sp.Expr = sp.Integer(0)
    is_exact: bool = True
    unknown: bool = False
    assumptions: list[str] = field(default_factory=list)

    def add(self, other: "Cost") -> "Cost":
        return Cost(
            worst=sp.Add(self.worst, other.worst),
            best=sp.Add(self.best, other.best),
            space=sp.Add(self.space, other.space),
            is_exact=self.is_exact and other.is_exact,
            unknown=self.unknown or other.unknown,
            assumptions=_merge_assumptions(self.assumptions, other.assumptions),
        )


@dataclass
class RangeInfo:
    start: sp.Expr
    stop: sp.Expr
    step: sp.Expr
    iterations: sp.Expr


def _merge_assumptions(*groups: Iterable[str]) -> list[str]:
    merged: list[str] = []
    for group in groups:
        for item in group:
            if item not in merged:
                merged.append(item)
    return merged


def _is_number(expr: sp.Expr) -> bool:
    return bool(getattr(expr, "is_number", False))


def _span_of_node(node: ast.AST) -> dict[str, int]:
    start_line = int(getattr(node, "lineno", 1))
    end_line = int(getattr(node, "end_lineno", start_line) or start_line)
    start_col = int(getattr(node, "col_offset", 0) or 0)
    end_col = int(getattr(node, "end_col_offset", start_col) or start_col)
    return {
        "startLine": max(1, start_line),
        "endLine": max(1, end_line),
        "startCol": max(0, start_col),
        "endCol": max(0, end_col),
    }


def _span_of_statements(statements: list[ast.stmt], fallback: dict[str, int]) -> dict[str, int]:
    if not statements:
        return fallback
    first = _span_of_node(statements[0])
    last = _span_of_node(statements[-1])
    return {
        "startLine": first["startLine"],
        "endLine": last["endLine"],
        "startCol": first["startCol"],
        "endCol": last["endCol"],
    }


class MathAnalyzer:
    def __init__(
        self,
        source: str,
        function_name: str | None,
        problem_family: str | None,
        provided_inputs: list[dict[str, Any]] | None,
    ) -> None:
        self.source = source
        self.source_lines = source.splitlines() or [""]
        self.requested_function = function_name
        self.requested_family = problem_family
        self.provided_inputs = provided_inputs or []
        self.blocks: list[dict[str, Any]] = []
        self.block_index: dict[str, dict[str, Any]] = {}
        self.unsupported: list[dict[str, Any]] = []
        self.symbols: dict[str, sp.Symbol] = {}
        self.symbol_order: list[str] = []
        self.input_order: list[dict[str, str]] = []
        self.collection_names: set[str] = set()
        self.matrix_names: set[str] = set()
        self.local_collections: set[str] = set()
        self.unsupported_block_ids: set[str] = set()
        self._block_counter = 0
        self._index_counter = 0
        self._assumptions: list[str] = list(BASE_ASSUMPTIONS)
        self.result_expression: sp.Expr = sp.Integer(0)

    # ------------------------------------------------------------------
    # Public entry point
    # ------------------------------------------------------------------
    def analyze(self) -> dict[str, Any]:
        started = time.perf_counter()
        tree = ast.parse(self.source)

        for item in self.provided_inputs:
            symbol_name = str(item.get("symbol", "")).strip()
            if not symbol_name:
                continue
            source_type = str(item.get("sourceType", "other"))
            self._register_input(
                symbol_name,
                str(item.get("description", "Parámetro declarado por el cliente.")),
                source_type,
            )

        functions = {
            node.name: node
            for node in tree.body
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))
        }
        target_function = self._select_function(tree, functions)

        module_span = {
            "startLine": 1,
            "endLine": max(1, len(self.source_lines)),
            "startCol": 0,
            "endCol": len(self.source_lines[-1]),
        }
        module_id = self._new_block("module", "module", module_span, None)

        if target_function is not None:
            if isinstance(target_function, ast.AsyncFunctionDef):
                self._add_unsupported(
                    module_id,
                    "unsupported_syntax",
                    "Las funciones async no forman parte del subconjunto soportado.",
                    _span_of_node(target_function),
                )
            function_cost = self._analyze_function(target_function, module_id)
            module_unit = function_cost.worst
            module_best = function_cost.best
            module_space = function_cost.space
            is_exact = function_cost.is_exact
            unknown = function_cost.unknown
            family = self.requested_family or self._infer_family(target_function.body)
        else:
            sequence_id = self._new_block("sequence", "module body", module_span, module_id)
            env: dict[str, sp.Expr] = {}
            body_cost = self._analyze_suite(
                tree.body,
                env,
                sp.Integer(1),
                sequence_id,
                "module body",
                module_span,
            )
            module_unit = body_cost.worst
            module_best = body_cost.best
            module_space = body_cost.space
            is_exact = body_cost.is_exact
            unknown = body_cost.unknown
            family = self.requested_family or self._infer_family(tree.body)

        module_unit = _safe_simplify(module_unit)
        module_best = _safe_simplify(module_best)
        module_space = _safe_simplify(module_space)
        self.result_expression = module_unit
        self._set_block_cost(
            module_id,
            unit=module_unit,
            frequency=sp.Integer(1),
            raw=module_unit,
            simplified=module_unit,
            space=module_space,
            is_exact=is_exact and not unknown,
            assumptions=[],
        )

        result_kind = "unknown" if unknown or self.unsupported else ("exact" if is_exact else "upper_bound")
        exact_expression = None if result_kind == "unknown" or not is_exact else _expr_string(module_unit)
        best_expression = None if result_kind == "unknown" else _expr_string(module_best)
        worst_expression = None if result_kind == "unknown" else _expr_string(module_unit)
        asymptotic = None if result_kind == "unknown" else _asymptotic(module_unit, self._used_symbols(module_unit))
        # Space can remain meaningful even when some time constructs are unknown
        # (for example, an unmodeled while loop after a known DP allocation).
        memory_expression = _expr_string(module_space)
        asymptotic_space = _asymptotic(module_space, self._used_symbols(module_space))

        input_parameters = self._final_input_parameters()
        all_assumptions = _merge_assumptions(self._assumptions, *[b["assumptions"] for b in self.blocks])

        return {
            "resultKind": result_kind,
            "rootBlockId": module_id,
            "inputParameters": input_parameters,
            "problemFamily": family,
            "exactExpression": exact_expression,
            "bestCaseExpression": best_expression,
            "worstCaseExpression": worst_expression,
            "asymptoticUpperBound": asymptotic,
            "memoryExpression": memory_expression,
            "asymptoticSpaceBound": asymptotic_space,
            "assumptions": all_assumptions,
            "blocks": self.blocks,
            "unsupportedConstructs": self.unsupported,
            "analysisMs": round((time.perf_counter() - started) * 1000.0, 3),
        }

    # ------------------------------------------------------------------
    # Function and suite analysis
    # ------------------------------------------------------------------
    def _select_function(
        self,
        tree: ast.Module,
        functions: dict[str, ast.FunctionDef | ast.AsyncFunctionDef],
    ) -> ast.FunctionDef | ast.AsyncFunctionDef | None:
        if self.requested_function:
            selected = functions.get(self.requested_function)
            if selected is None:
                raise ValueError(f"Function '{self.requested_function}' was not found")
            return selected

        executable = [
            node
            for node in tree.body
            if not isinstance(
                node,
                (
                    ast.FunctionDef,
                    ast.AsyncFunctionDef,
                    ast.ClassDef,
                    ast.Import,
                    ast.ImportFrom,
                ),
            )
            and not (isinstance(node, ast.Expr) and isinstance(node.value, ast.Constant))
        ]
        if len(functions) == 1 and not executable:
            return next(iter(functions.values()))
        return None

    def _analyze_function(
        self,
        node: ast.FunctionDef | ast.AsyncFunctionDef,
        parent_id: str,
    ) -> Cost:
        function_span = _span_of_node(node)
        function_id = self._new_block(
            "function",
            f"function {node.name}",
            function_span,
            parent_id,
        )
        env: dict[str, sp.Expr] = {}
        for argument in node.args.args:
            description, source_type = self._infer_parameter(argument.arg)
            self._register_input(argument.arg, description, source_type)
            env[argument.arg] = self._get_symbol(argument.arg)

        sequence_id = self._new_block(
            "sequence",
            f"body of {node.name}",
            _span_of_statements(node.body, function_span),
            function_id,
        )
        cost = self._analyze_suite(
            node.body,
            env,
            sp.Integer(1),
            sequence_id,
            f"body of {node.name}",
            _span_of_statements(node.body, function_span),
        )
        self._set_block_cost(
            function_id,
            unit=cost.worst,
            frequency=sp.Integer(1),
            raw=cost.worst,
            simplified=cost.worst,
            space=cost.space,
            is_exact=cost.is_exact and not cost.unknown,
            assumptions=cost.assumptions,
        )
        return cost

    def _analyze_suite(
        self,
        statements: list[ast.stmt],
        env: dict[str, sp.Expr],
        frequency: sp.Expr,
        block_id: str,
        label: str,
        fallback_span: dict[str, int],
    ) -> Cost:
        local_env = dict(env)
        worst = sp.Integer(0)
        best = sp.Integer(0)
        space = sp.Integer(0)
        is_exact = True
        unknown = False
        assumptions: list[str] = []
        raw_parts: list[str] = []

        for statement in statements:
            cost = self._analyze_statement(statement, local_env, frequency, block_id)
            worst = sp.Add(worst, cost.worst)
            best = sp.Add(best, cost.best)
            space = sp.Add(space, cost.space)
            is_exact = is_exact and cost.is_exact
            unknown = unknown or cost.unknown
            assumptions = _merge_assumptions(assumptions, cost.assumptions)
            raw_parts.append(_expr_string(cost.worst))

        worst = _safe_simplify(worst)
        best = _safe_simplify(best)
        space = _safe_simplify(space)
        raw = " + ".join(part for part in raw_parts if part != "0") or "0"
        self._set_block_cost(
            block_id,
            unit=worst,
            frequency=frequency,
            raw=raw,
            simplified=sp.Mul(frequency, worst),
            space=space,
            is_exact=is_exact and not unknown,
            assumptions=assumptions,
        )
        self._ensure_span(block_id, _span_of_statements(statements, fallback_span))
        self._set_block_label(block_id, label)
        return Cost(
            worst=worst,
            best=best,
            space=space,
            is_exact=is_exact,
            unknown=unknown,
            assumptions=assumptions,
        )

    def _analyze_statement(
        self,
        statement: ast.stmt,
        env: dict[str, sp.Expr],
        frequency: sp.Expr,
        parent_id: str,
    ) -> Cost:
        if isinstance(statement, ast.For):
            return self._analyze_for(statement, env, frequency, parent_id)
        if isinstance(statement, ast.While):
            return self._analyze_while(statement, env, frequency, parent_id)
        if isinstance(statement, ast.If):
            return self._analyze_if(statement, env, frequency, parent_id)
        return self._analyze_simple(statement, env, frequency, parent_id)

    # ------------------------------------------------------------------
    # Loops
    # ------------------------------------------------------------------
    def _analyze_for(
        self,
        statement: ast.For,
        env: dict[str, sp.Expr],
        frequency: sp.Expr,
        parent_id: str,
    ) -> Cost:
        span = _span_of_node(statement)
        label = f"for {ast.unparse(statement.target)} in {ast.unparse(statement.iter)}"
        block_id = self._new_block("for_loop", label[:300], span, parent_id)
        assumptions: list[str] = []

        target_name = self._target_name(statement.target)
        range_info: RangeInfo | None = None
        iter_kind = "range"
        try:
            range_info = self._parse_range(statement.iter, env)
        except UnsupportedExpression as error:
            self._add_unsupported(block_id, error.reason, error.detail, span)
            self._set_unknown_block(block_id, frequency)
            return Cost(unknown=True, assumptions=[error.detail])

        if range_info is None:
            iter_kind = "collection"
            iterations = self._collection_length(statement.iter, env)
            if iterations is None:
                self._add_unsupported(
                    block_id,
                    "unmodeled_call",
                    "No se puede determinar la longitud de la colección iterada.",
                    span,
                )
                self._set_unknown_block(block_id, frequency)
                return Cost(unknown=True)
            assumptions.append(
                "La colección iterada se modela mediante su longitud simbólica."
            )
        else:
            iterations = range_info.iterations

        bound_names = self._bound_names(statement.iter)
        mutated = self._mutated_names(statement.body)
        conflicting = sorted(
            (bound_names | ({target_name} if target_name else set())) & mutated
        )

        if conflicting:
            detail = (
                "El cuerpo del ciclo muta variables que participan en su cota o en su variable "
                f"de control: {', '.join(conflicting)}."
            )
            self._add_unsupported(block_id, "loop_bound_mutated", detail, span)
            assumptions.append(detail)
            self._set_unknown_block(block_id, frequency)
            return Cost(unknown=True, assumptions=assumptions)

        early_exit = self._early_exit_kinds(statement.body)
        if "break" in early_exit or "return" in early_exit:
            assumptions.append(
                "La salida anticipada (break/return) se modela como cota superior; el mejor caso puede ser menor."
            )
        if "continue" in early_exit:
            assumptions.append(
                "continue no altera el número de iteraciones, pero puede omitir trabajo del cuerpo."
            )

        target_symbol = (
            self._get_local_symbol(target_name) if target_name else sp.Symbol("_item", integer=True)
        )
        body_env = dict(env)
        body_env[target_name or "_item"] = target_symbol

        body_sequence_id = self._new_block(
            "sequence",
            f"body of {label}"[:300],
            _span_of_statements(statement.body, span),
            block_id,
        )
        body_frequency = sp.Mul(frequency, iterations)
        body_cost = self._analyze_suite(
            statement.body,
            body_env,
            body_frequency,
            body_sequence_id,
            f"body of {label}"[:300],
            _span_of_statements(statement.body, span),
        )
        assumptions = _merge_assumptions(assumptions, body_cost.assumptions)

        if range_info is not None:
            local_total = self._sum_range_body(
                body_cost.worst,
                target_symbol,
                range_info,
            )
            local_best = self._sum_range_body(
                body_cost.best,
                target_symbol,
                range_info,
            )
            raw_expression = self._range_sum_string(body_cost.worst, target_symbol, range_info)
        else:
            local_total = sp.Mul(iterations, body_cost.worst)
            local_best = sp.Mul(iterations, body_cost.best)
            raw_expression = f"{_expr_string(iterations)} * ({_expr_string(body_cost.worst)})"

        if "break" in early_exit or "return" in early_exit:
            local_best = sp.Integer(0) if "return" in early_exit and body_cost.best == 0 else body_cost.best

        local_total = _safe_simplify(local_total)
        local_best = _safe_simplify(local_best)
        local_space = body_cost.space
        appended = self._appended_collection_counts(statement.body)
        for name, count in appended.items():
            if name in env:
                local_space = sp.Add(local_space, sp.Mul(iterations, count))
        is_exact = body_cost.is_exact and not body_cost.unknown and not early_exit
        total = sp.Mul(frequency, local_total)
        self._set_block_cost(
            block_id,
            unit=body_cost.worst,
            frequency=sp.Mul(frequency, iterations),
            raw=raw_expression,
            simplified=total,
            space=local_space,
            is_exact=is_exact,
            assumptions=assumptions,
        )

        if statement.orelse:
            else_sequence_id = self._new_block(
                "sequence",
                f"else of {label}"[:300],
                _span_of_statements(statement.orelse, span),
                block_id,
            )
            else_cost = self._analyze_suite(
                statement.orelse,
                dict(env),
                frequency,
                else_sequence_id,
                f"else of {label}"[:300],
                _span_of_statements(statement.orelse, span),
            )
            local_total = sp.Add(local_total, else_cost.worst)
            local_best = sp.Add(local_best, else_cost.best)
            local_space = sp.Add(local_space, else_cost.space)
            is_exact = is_exact and else_cost.is_exact

        return Cost(
            worst=local_total,
            best=local_best,
            space=_safe_simplify(local_space),
            is_exact=is_exact,
            unknown=body_cost.unknown,
            assumptions=assumptions,
        )

    def _analyze_while(
        self,
        statement: ast.While,
        env: dict[str, sp.Expr],
        frequency: sp.Expr,
        parent_id: str,
    ) -> Cost:
        span = _span_of_node(statement)
        label = f"while {ast.unparse(statement.test)}"
        block_id = self._new_block("while_loop", label[:300], span, parent_id)
        detail = (
            "El ciclo while no se modela simbólicamente porque su cota no puede demostrarse "
            "a partir del AST."
        )
        self._add_unsupported(block_id, "unbounded_loop", detail, span)
        self._set_unknown_block(block_id, frequency)

        body_sequence_id = self._new_block(
            "sequence",
            f"body of {label}"[:300],
            _span_of_statements(statement.body, span),
            block_id,
        )
        body_cost = self._analyze_suite(
            statement.body,
            dict(env),
            frequency,
            body_sequence_id,
            f"body of {label}"[:300],
            _span_of_statements(statement.body, span),
        )
        return Cost(
            space=body_cost.space,
            unknown=True,
            is_exact=False,
            assumptions=[detail],
        )

    def _parse_range(self, node: ast.AST, env: dict[str, sp.Expr]) -> RangeInfo | None:
        if not (
            isinstance(node, ast.Call)
            and isinstance(node.func, ast.Name)
            and node.func.id == "range"
        ):
            return None

        if not 1 <= len(node.args) <= 3 or node.keywords:
            raise UnsupportedExpression(
                "unsupported_syntax",
                "range() debe recibir entre uno y tres argumentos posicionales.",
            )

        try:
            evaluated = [self._eval_expr(argument, env) for argument in node.args]
        except UnsupportedExpression as error:
            raise error

        if len(evaluated) == 1:
            start, stop, step = sp.Integer(0), evaluated[0], sp.Integer(1)
        elif len(evaluated) == 2:
            start, stop, step = evaluated[0], evaluated[1], sp.Integer(1)
        else:
            start, stop, step = evaluated[0], evaluated[1], evaluated[2]

        if not _is_number(step) or step == 0:
            raise UnsupportedExpression(
                "non_constant_step",
                "El paso de range() debe ser una constante entera distinta de cero.",
            )
        if getattr(step, "is_integer", False) is False:
            raise UnsupportedExpression(
                "non_constant_step",
                "El paso de range() debe ser entero.",
            )

        raw_count = sp.ceiling((stop - start) / step)
        if _is_number(raw_count):
            iterations = sp.Integer(max(0, int(raw_count)))
        else:
            iterations = _safe_simplify(raw_count)
        return RangeInfo(start=start, stop=stop, step=step, iterations=iterations)

    def _sum_range_body(self, body: sp.Expr, target: sp.Symbol, info: RangeInfo) -> sp.Expr:
        if _is_number(info.iterations) and int(info.iterations) == 0:
            return sp.Integer(0)
        index = self._next_index_symbol()
        substituted = body.subs(target, info.start + index * info.step)
        try:
            summed = sp.Sum(substituted, (index, 0, info.iterations - 1)).doit()
        except Exception:
            summed = sp.Sum(substituted, (index, 0, info.iterations - 1))
        return _safe_simplify(summed)

    def _range_sum_string(self, body: sp.Expr, target: sp.Symbol, info: RangeInfo) -> str:
        if _is_number(info.iterations) and int(info.iterations) == 0:
            return "0"
        index = sp.Symbol("k", integer=True, nonnegative=True)
        substituted = body.subs(target, info.start + index * info.step)
        return str(sp.Sum(substituted, (index, 0, info.iterations - 1)))

    # ------------------------------------------------------------------
    # Conditionals and simple statements
    # ------------------------------------------------------------------
    def _analyze_if(
        self,
        statement: ast.If,
        env: dict[str, sp.Expr],
        frequency: sp.Expr,
        parent_id: str,
    ) -> Cost:
        span = _span_of_node(statement)
        label = f"if {ast.unparse(statement.test)}"
        block_id = self._new_block("conditional", label[:300], span, parent_id)
        assumptions = ["El condicional se modela con la cota superior de sus ramas."]

        body_sequence_id = self._new_block(
            "sequence",
            f"if body at line {span['startLine']}",
            _span_of_statements(statement.body, span),
            block_id,
        )
        body_cost = self._analyze_suite(
            statement.body,
            dict(env),
            frequency,
            body_sequence_id,
            f"if body at line {span['startLine']}",
            _span_of_statements(statement.body, span),
        )

        if statement.orelse:
            else_sequence_id = self._new_block(
                "sequence",
                f"else body at line {span['startLine']}",
                _span_of_statements(statement.orelse, span),
                block_id,
            )
            else_cost = self._analyze_suite(
                statement.orelse,
                dict(env),
                frequency,
                else_sequence_id,
                f"else body at line {span['startLine']}",
                _span_of_statements(statement.orelse, span),
            )
            branch_worst = sp.Max(body_cost.worst, else_cost.worst)
            branch_best = sp.Min(body_cost.best, else_cost.best)
            branch_space = sp.Max(body_cost.space, else_cost.space)
            is_exact = False
            unknown = body_cost.unknown or else_cost.unknown
        else:
            branch_worst = sp.Max(body_cost.worst, sp.Integer(0))
            branch_best = sp.Integer(0)
            branch_space = body_cost.space
            is_exact = False
            unknown = body_cost.unknown

        unit_worst = sp.Add(sp.Integer(1), branch_worst)
        unit_best = sp.Add(sp.Integer(1), branch_best)
        self._set_block_cost(
            block_id,
            unit=unit_worst,
            frequency=frequency,
            raw=unit_worst,
            simplified=sp.Mul(frequency, unit_worst),
            space=branch_space,
            is_exact=is_exact and not unknown,
            assumptions=_merge_assumptions(assumptions, body_cost.assumptions),
        )
        return Cost(
            worst=_safe_simplify(unit_worst),
            best=_safe_simplify(unit_best),
            space=_safe_simplify(branch_space),
            is_exact=is_exact,
            unknown=unknown,
            assumptions=_merge_assumptions(assumptions, body_cost.assumptions),
        )

    def _analyze_simple(
        self,
        statement: ast.stmt,
        env: dict[str, sp.Expr],
        frequency: sp.Expr,
        parent_id: str,
    ) -> Cost:
        span = _span_of_node(statement)
        label = self._statement_label(statement)
        block_id = self._new_block("statement", label, span, parent_id)
        assumptions: list[str] = []
        unknown = False
        space = sp.Integer(0)

        if isinstance(statement, ast.Pass):
            unit = sp.Integer(0)
        elif isinstance(statement, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            unit = sp.Integer(1)
            if isinstance(statement, ast.AsyncFunctionDef):
                self._add_unsupported(
                    block_id,
                    "unsupported_syntax",
                    "Las definiciones async no forman parte del subconjunto soportado.",
                    span,
                )
                unknown = True
        elif isinstance(statement, (ast.Import, ast.ImportFrom)):
            unit = sp.Integer(1)
            assumptions.append("Las importaciones se contabilizan como costo unitario; su código no se analiza.")
        elif isinstance(statement, (ast.Break, ast.Continue)):
            unit = sp.Integer(1)
            assumptions.append("break/continue se contabilizan como una operación elemental.")
        elif isinstance(statement, ast.Return):
            unit = sp.Integer(1)
            if statement.value is not None:
                try:
                    unit = sp.Add(unit, self._expr_cost(statement.value, env, block_id))
                    space = self._expr_space(statement.value, env, block_id)
                except UnsupportedExpression as error:
                    self._add_unsupported(block_id, error.reason, error.detail, span)
                    unknown = True
        elif isinstance(statement, ast.Assign):
            value_cost = self._expr_cost(statement.value, env, block_id)
            unit = sp.Add(sp.Integer(1), value_cost)
            space = self._expr_space(statement.value, env, block_id)
            if len(statement.targets) == 1 and isinstance(statement.targets[0], ast.Name):
                name = statement.targets[0].id
                try:
                    value = self._eval_expr(statement.value, env)
                except UnsupportedExpression:
                    value = None
                if value is not None:
                    env[name] = value
                if self._is_collection_value(statement.value):
                    self.local_collections.add(name)
                    length = self._collection_length(statement.value, env)
                    if length is not None:
                        env[name] = length
        elif isinstance(statement, ast.AugAssign):
            unit = sp.Max(1, self._expr_cost(statement.value, env, block_id))
            space = self._expr_space(statement.value, env, block_id)
            if isinstance(statement.target, ast.Name) and statement.target.id in env:
                try:
                    right = self._eval_expr(statement.value, env)
                    env[statement.target.id] = self._eval_binop(
                        statement.op, env[statement.target.id], right
                    )
                except UnsupportedExpression:
                    env.pop(statement.target.id, None)
        elif isinstance(statement, ast.AnnAssign):
            unit = sp.Integer(1)
            if statement.value is not None:
                unit = sp.Add(sp.Integer(1), self._expr_cost(statement.value, env, block_id))
                space = self._expr_space(statement.value, env, block_id)
                if isinstance(statement.target, ast.Name) and self._is_collection_value(statement.value):
                    self.local_collections.add(statement.target.id)
                    length = self._collection_length(statement.value, env)
                    if length is not None:
                        env[statement.target.id] = length
        elif isinstance(statement, ast.Expr):
            unit = self._expr_cost(statement.value, env, block_id)
            space = self._expr_space(statement.value, env, block_id)
        elif isinstance(statement, ast.Raise):
            unit = sp.Integer(1)
            if statement.exc is not None:
                unit = sp.Add(unit, self._expr_cost(statement.exc, env, block_id))
                space = self._expr_space(statement.exc, env, block_id)
        elif isinstance(statement, (ast.Assert, ast.Delete, ast.Global, ast.Nonlocal)):
            unit = sp.Integer(1)
        elif isinstance(statement, (ast.With, ast.AsyncWith)):
            unit = sp.Integer(1)
            self._add_unsupported(
                block_id,
                "unsupported_syntax",
                "with no forma parte del subconjunto soportado; se usan sus sentencias como cota superior.",
                span,
            )
            assumptions.append("El bloque with se modela con una cota superior de sus sentencias.")
            for child in statement.body:
                child_cost = self._analyze_statement(child, dict(env), frequency, block_id)
                unit = sp.Add(unit, child_cost.worst)
                space = sp.Add(space, child_cost.space)
                unknown = unknown or child_cost.unknown
        elif isinstance(statement, ast.Try):
            unit = sp.Integer(1)
            self._add_unsupported(
                block_id,
                "unsupported_syntax",
                "try/except no forma parte del subconjunto soportado; se usa una cota superior.",
                span,
            )
            for child in statement.body + statement.orelse + statement.finalbody:
                child_cost = self._analyze_statement(child, dict(env), frequency, block_id)
                unit = sp.Add(unit, child_cost.worst)
                space = sp.Add(space, child_cost.space)
                unknown = unknown or child_cost.unknown
        elif isinstance(statement, ast.Match):
            unit = sp.Integer(1)
            self._add_unsupported(
                block_id,
                "unsupported_syntax",
                "match/case no forma parte del subconjunto soportado; se usa una cota superior.",
                span,
            )
            for case in statement.cases:
                for child in case.body:
                    child_cost = self._analyze_statement(child, dict(env), frequency, block_id)
                    unit = sp.Add(unit, child_cost.worst)
                    space = sp.Add(space, child_cost.space)
                    unknown = unknown or child_cost.unknown
        else:
            unit = sp.Integer(1)
            self._add_unsupported(
                block_id,
                "unsupported_syntax",
                f"Sentencia no soportada: {type(statement).__name__}.",
                span,
            )
            unknown = True

        unknown = unknown or block_id in self.unsupported_block_ids
        unit = _safe_simplify(unit)
        space = _safe_simplify(space)
        self._set_block_cost(
            block_id,
            unit=unit,
            frequency=frequency,
            raw=unit,
            simplified=sp.Mul(frequency, unit),
            space=space,
            is_exact=not unknown,
            assumptions=assumptions,
        )
        return Cost(
            worst=unit,
            best=unit,
            space=space,
            is_exact=not unknown,
            unknown=unknown,
            assumptions=assumptions,
        )

    # ------------------------------------------------------------------
    # Expression costs
    # ------------------------------------------------------------------
    def _expr_cost(self, node: ast.AST, env: dict[str, sp.Expr], block_id: str) -> sp.Expr:
        if isinstance(node, ast.Constant):
            return sp.Integer(0)
        if isinstance(node, ast.Name):
            return sp.Integer(0)
        if isinstance(node, (ast.Attribute, ast.Starred)):
            return sp.Integer(0)
        if isinstance(node, ast.BinOp):
            if isinstance(node.op, ast.Mult):
                left_is_collection = self._is_collection_expression(node.left)
                right_is_collection = self._is_collection_expression(node.right)
                left_length = self._collection_length(node.left, env)
                right_length = self._collection_length(node.right, env)
                if left_is_collection and not right_is_collection and left_length is not None:
                    try:
                        factor = self._eval_expr(node.right, env)
                    except UnsupportedExpression:
                        factor = sp.Integer(1)
                    return _safe_simplify(sp.Mul(left_length, factor))
                if right_is_collection and not left_is_collection and right_length is not None:
                    try:
                        factor = self._eval_expr(node.left, env)
                    except UnsupportedExpression:
                        factor = sp.Integer(1)
                    return _safe_simplify(sp.Mul(right_length, factor))
            return sp.Add(
                sp.Integer(1),
                sp.Add(self._expr_cost(node.left, env, block_id), self._expr_cost(node.right, env, block_id)),
            )
        if isinstance(node, ast.BoolOp):
            return sp.Add(
                sp.Integer(1),
                sum((self._expr_cost(value, env, block_id) for value in node.values), sp.Integer(0)),
            )
        if isinstance(node, ast.UnaryOp):
            return sp.Add(sp.Integer(1), self._expr_cost(node.operand, env, block_id))
        if isinstance(node, ast.Compare):
            cost = sp.Add(sp.Integer(1), self._expr_cost(node.left, env, block_id))
            for operator, comparator in zip(node.ops, node.comparators):
                if isinstance(operator, (ast.In, ast.NotIn)):
                    membership = self._membership_cost(comparator, env)
                    cost = sp.Add(cost, membership)
                cost = sp.Add(cost, self._expr_cost(comparator, env, block_id))
            return cost
        if isinstance(node, ast.Subscript):
            return sp.Add(sp.Integer(1), self._expr_cost(node.value, env, block_id))
        if isinstance(node, ast.IfExp):
            return sp.Add(
                sp.Integer(1),
                sp.Max(
                    self._expr_cost(node.body, env, block_id),
                    self._expr_cost(node.orelse, env, block_id),
                ),
            )
        if isinstance(node, ast.Call):
            return self._call_cost(node, env, block_id)
        if isinstance(node, (ast.ListComp, ast.SetComp, ast.DictComp, ast.GeneratorExp)):
            length = self._collection_length(node, env)
            if length is None:
                return sp.Integer(1)
            if isinstance(node, ast.DictComp):
                element_cost = sp.Add(
                    self._expr_cost(node.key, env, block_id),
                    self._expr_cost(node.value, env, block_id),
                )
            else:
                element_cost = self._expr_cost(node.elt, env, block_id)
            return _safe_simplify(sp.Mul(length, sp.Add(sp.Integer(1), element_cost)))
        if isinstance(node, ast.Lambda):
            self._add_unsupported(
                block_id,
                "dynamic_construct",
                "Las lambdas no se modelan simbólicamente.",
                _span_of_node(node),
            )
            return sp.Integer(1)
        return sp.Integer(0)

    def _expr_space(self, node: ast.AST, env: dict[str, sp.Expr], block_id: str) -> sp.Expr:
        """Auxiliary space allocated by an expression.

        Input names are references, not allocations, so they contribute zero.
        Fresh literals, comprehensions, and calls such as sorted() are counted.
        """
        if isinstance(node, (ast.Constant, ast.Name, ast.Attribute, ast.Starred)):
            return sp.Integer(0)
        if isinstance(node, ast.BinOp):
            own = sp.Integer(0)
            if isinstance(node.op, ast.Mult):
                left_is_collection = self._is_collection_expression(node.left)
                right_is_collection = self._is_collection_expression(node.right)
                left_length = self._collection_length(node.left, env)
                right_length = self._collection_length(node.right, env)
                if left_is_collection and not right_is_collection and left_length is not None:
                    try:
                        own = sp.Mul(left_length, self._eval_expr(node.right, env))
                    except UnsupportedExpression:
                        own = left_length
                elif right_is_collection and not left_is_collection and right_length is not None:
                    try:
                        own = sp.Mul(right_length, self._eval_expr(node.left, env))
                    except UnsupportedExpression:
                        own = right_length
            children = sp.Add(
                self._expr_space(node.left, env, block_id),
                self._expr_space(node.right, env, block_id),
            )
            return _safe_simplify(sp.Add(own, children))
        if isinstance(node, ast.BoolOp):
            return _safe_simplify(
                sum((self._expr_space(value, env, block_id) for value in node.values), sp.Integer(0))
            )
        if isinstance(node, ast.UnaryOp):
            return self._expr_space(node.operand, env, block_id)
        if isinstance(node, ast.Compare):
            children = [self._expr_space(node.left, env, block_id)]
            children.extend(self._expr_space(item, env, block_id) for item in node.comparators)
            return _safe_simplify(sum(children, sp.Integer(0)))
        if isinstance(node, ast.Subscript):
            return self._expr_space(node.value, env, block_id)
        if isinstance(node, ast.IfExp):
            return sp.Max(
                self._expr_space(node.body, env, block_id),
                self._expr_space(node.orelse, env, block_id),
            )
        if isinstance(node, (ast.List, ast.Tuple, ast.Set)):
            element_space = sum(
                (self._expr_space(element, env, block_id) for element in node.elts), sp.Integer(0)
            )
            return _safe_simplify(sp.Add(len(node.elts), element_space))
        if isinstance(node, ast.Dict):
            keys_space = sum(
                (self._expr_space(key, env, block_id) for key in node.keys), sp.Integer(0)
            )
            values_space = sum(
                (self._expr_space(value, env, block_id) for value in node.values), sp.Integer(0)
            )
            return _safe_simplify(sp.Add(len(node.keys), sp.Add(keys_space, values_space)))
        if isinstance(node, (ast.ListComp, ast.SetComp, ast.DictComp)):
            length = self._collection_length(node, env)
            if length is None:
                return sp.Integer(0)
            if isinstance(node, ast.DictComp):
                element_space = sp.Add(
                    self._expr_space(node.key, env, block_id),
                    self._expr_space(node.value, env, block_id),
                )
            else:
                element_space = self._expr_space(node.elt, env, block_id)
            return _safe_simplify(sp.Mul(length, sp.Add(1, element_space)))
        if isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name):
                if node.func.id in {"sorted", "list", "tuple", "set"} and node.args:
                    length = self._collection_length(node.args[0], env)
                    return length if length is not None else sp.Integer(0)
                return sum(
                    (self._expr_space(argument, env, block_id) for argument in node.args),
                    sp.Integer(0),
                )
            if isinstance(node.func, ast.Attribute):
                if node.func.attr == "copy":
                    length = self._collection_length(node.func.value, env)
                    return length if length is not None else sp.Integer(0)
                return sum(
                    (self._expr_space(argument, env, block_id) for argument in node.args),
                    sp.Integer(0),
                )
        return sp.Integer(0)

    def _call_cost(self, node: ast.Call, env: dict[str, sp.Expr], block_id: str) -> sp.Expr:
        span = _span_of_node(node)
        if isinstance(node.func, ast.Name):
            name = node.func.id
            if name in DYNAMIC_CALLS:
                self._add_unsupported(
                    block_id,
                    "dynamic_construct",
                    f"La llamada dinámica {name}() no se modela.",
                    span,
                )
                return sp.Integer(1)
            if name == "len":
                return sp.Integer(1)
            if name in NUMERIC_BUILTINS:
                return sp.Integer(1)
            if name in COLLECTION_BUILTINS:
                if not node.args:
                    return sp.Integer(1)
                length = self._collection_length(node.args[0], env)
                if length is None:
                    return sp.Integer(1)
                if name == "sorted":
                    return sp.Mul(length, sp.log(sp.Max(length, sp.Integer(1))))
                return length
            if name == "range":
                return sp.Integer(1)
            if name in {"enumerate", "zip"} and node.args:
                length = self._collection_length(node.args[0], env)
                return length if length is not None else sp.Integer(1)
            if name in {"print", "input", "open"}:
                self._add_unsupported(
                    block_id,
                    "unmodeled_call",
                    f"{name}() realiza E/S y queda fuera del subconjunto soportado.",
                    span,
                )
                return sp.Integer(1)
            self._add_unsupported(
                block_id,
                "unmodeled_call",
                f"La llamada {name}() no está modelada.",
                span,
            )
            return sp.Integer(1)

        if isinstance(node.func, ast.Attribute):
            method = node.func.attr
            receiver = node.func.value
            length = self._collection_length(receiver, env)
            if method in {"append", "add", "discard"}:
                return sp.Integer(1)
            if method in {"pop", "remove"}:
                if method == "pop" and node.args:
                    try:
                        index = self._eval_expr(node.args[0], env)
                    except UnsupportedExpression:
                        index = None
                    if index is not None and index == 0 and length is not None:
                        return length
                return length if method == "remove" and length is not None else sp.Integer(1)
            if method == "insert":
                if node.args:
                    try:
                        index = self._eval_expr(node.args[0], env)
                    except UnsupportedExpression:
                        index = None
                    if index is not None and index == 0 and length is not None:
                        return length
                return sp.Integer(1)
            if method in {"sort", "reverse"}:
                if length is None:
                    return sp.Integer(1)
                if method == "sort":
                    return sp.Mul(length, sp.log(sp.Max(length, sp.Integer(1))))
                return length
            if method in {"keys", "values", "items", "copy"}:
                return sp.Integer(1)
            if method in {
                "lower",
                "upper",
                "strip",
                "lstrip",
                "rstrip",
                "replace",
                "startswith",
                "endswith",
                "isalnum",
                "isalpha",
                "isdigit",
                "isspace",
                "find",
                "count",
                "index",
                "split",
                "join",
            }:
                return length if length is not None else sp.Integer(1)
            self._add_unsupported(
                block_id,
                "unmodeled_call",
                f"El método {method}() no está modelado.",
                span,
            )
            return sp.Integer(1)

        self._add_unsupported(
            block_id,
            "unmodeled_call",
            "La llamada no tiene un destino estático modelado.",
            span,
        )
        return sp.Integer(1)

    def _membership_cost(self, container: ast.AST, env: dict[str, sp.Expr]) -> sp.Expr:
        if isinstance(container, (ast.Dict, ast.Set)):
            return sp.Integer(1)
        length = self._collection_length(container, env)
        return length if length is not None else sp.Integer(1)

    def _is_collection_expression(self, node: ast.AST) -> bool:
        if isinstance(node, (ast.List, ast.Tuple, ast.Set, ast.Dict, ast.ListComp, ast.SetComp, ast.DictComp)):
            return True
        if isinstance(node, ast.Name):
            return (
                node.id in self.collection_names
                or node.id in self.matrix_names
                or node.id in self.local_collections
            )
        return False

    def _is_collection_value(self, node: ast.AST) -> bool:
        if self._is_collection_expression(node):
            return True
        if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Mult):
            return self._is_collection_expression(node.left) or self._is_collection_expression(node.right)
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
            return node.func.id in {"list", "tuple", "set", "dict", "frozenset", "sorted", "reversed", "enumerate", "zip"}
        return False

    def _collection_length(self, node: ast.AST, env: dict[str, sp.Expr]) -> sp.Expr | None:
        if isinstance(node, ast.Constant) and isinstance(node.value, str):
            return sp.Integer(len(node.value))
        if isinstance(node, (ast.List, ast.Tuple, ast.Set)):
            return sp.Integer(len(node.elts))
        if isinstance(node, ast.Dict):
            return sp.Integer(len(node.keys))
        if isinstance(node, (ast.ListComp, ast.SetComp, ast.DictComp, ast.GeneratorExp)):
            return self._comprehension_length(node, env)
        if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Mult):
            left_length = self._collection_length(node.left, env)
            right_length = self._collection_length(node.right, env)
            if left_length is not None and right_length is None:
                try:
                    factor = self._eval_expr(node.right, env)
                except UnsupportedExpression:
                    return None
                return sp.Mul(left_length, factor)
            if right_length is not None and left_length is None:
                try:
                    factor = self._eval_expr(node.left, env)
                except UnsupportedExpression:
                    return None
                return sp.Mul(right_length, factor)
        if isinstance(node, ast.Subscript):
            if isinstance(node.value, ast.Name) and node.value.id in self.matrix_names:
                return self._get_symbol(f"len_{node.value.id}_0")
            if isinstance(node.slice, ast.Slice):
                base_length = self._collection_length(node.value, env)
                if base_length is not None:
                    lower = node.slice.lower
                    if lower is None:
                        return base_length
                    try:
                        start = self._eval_expr(lower, env)
                    except UnsupportedExpression:
                        return base_length
                    return sp.Max(0, sp.Add(base_length, sp.Mul(-1, start)))
        if isinstance(node, ast.Name):
            name = node.id
            if name in self.matrix_names or name in self.collection_names:
                return self._length_symbol(name)
            if name in self.local_collections and name in env:
                return env[name]
            if name.endswith("s"):
                return self._length_symbol(name)
            return None
        if isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name):
                if node.func.id == "range":
                    try:
                        info = self._parse_range(node, env)
                    except UnsupportedExpression:
                        return None
                    return info.iterations if info is not None else None
                if node.func.id == "len" and node.args:
                    return self._collection_length(node.args[0], env)
                if node.func.id in {"list", "tuple", "set", "sorted", "reversed"} and node.args:
                    return self._collection_length(node.args[0], env)
                if node.func.id in {"enumerate", "zip"} and node.args:
                    return self._collection_length(node.args[0], env)
            if isinstance(node.func, ast.Attribute):
                if node.func.attr in {
                    "lower",
                    "upper",
                    "strip",
                    "lstrip",
                    "rstrip",
                    "replace",
                    "split",
                }:
                    return self._collection_length(node.func.value, env)
        return None

    def _comprehension_length(
        self,
        node: ast.ListComp | ast.SetComp | ast.DictComp | ast.GeneratorExp,
        env: dict[str, sp.Expr],
    ) -> sp.Expr | None:
        length = sp.Integer(1)
        for generator in node.generators:
            generator_length = self._collection_length(generator.iter, env)
            if generator_length is None:
                return None
            length = sp.Mul(length, generator_length)
        return _safe_simplify(length)

    # ------------------------------------------------------------------
    # Safe expression evaluation for range bounds
    # ------------------------------------------------------------------
    def _eval_expr(self, node: ast.AST, env: dict[str, sp.Expr]) -> sp.Expr:
        if isinstance(node, ast.Constant):
            if isinstance(node.value, (int, bool)):
                return sp.Integer(node.value)
            if isinstance(node.value, float):
                return sp.Float(node.value)
            raise UnsupportedExpression(
                "unsupported_syntax",
                "Solo se admiten constantes numéricas en las cotas de ciclo.",
            )
        if isinstance(node, ast.Name):
            if node.id in env:
                return env[node.id]
            return self._get_symbol(node.id)
        if isinstance(node, ast.BinOp):
            left = self._eval_expr(node.left, env)
            right = self._eval_expr(node.right, env)
            return self._eval_binop(node.op, left, right)
        if isinstance(node, ast.UnaryOp):
            operand = self._eval_expr(node.operand, env)
            if isinstance(node.op, ast.USub):
                return sp.Mul(-1, operand)
            if isinstance(node.op, ast.UAdd):
                return operand
            raise UnsupportedExpression(
                "unsupported_syntax",
                "Operador unario no soportado en una cota de ciclo.",
            )
        if isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and node.func.id == "len" and node.args:
                length = self._collection_length(node.args[0], env)
                if length is not None:
                    return length
            if isinstance(node.func, ast.Name) and node.func.id in {"int", "float", "abs"} and node.args:
                value = self._eval_expr(node.args[0], env)
                if node.func.id == "abs":
                    return sp.Abs(value)
                return value
            if isinstance(node.func, ast.Name) and node.func.id == "min" and node.args:
                return sp.Min(*[self._eval_expr(arg, env) for arg in node.args])
            if isinstance(node.func, ast.Name) and node.func.id == "max" and node.args:
                return sp.Max(*[self._eval_expr(arg, env) for arg in node.args])
            raise UnsupportedExpression(
                "unmodeled_call",
                f"No se puede evaluar la llamada {ast.unparse(node)} en una cota de ciclo.",
            )
        if isinstance(node, ast.Subscript):
            raise UnsupportedExpression(
                "unsupported_syntax",
                "Las cotas de ciclo no pueden depender de indexaciones arbitrarias.",
            )
        raise UnsupportedExpression(
            "unsupported_syntax",
            f"Expresión no soportada en una cota de ciclo: {type(node).__name__}.",
        )

    def _eval_binop(self, operator: ast.operator, left: sp.Expr, right: sp.Expr) -> sp.Expr:
        if isinstance(operator, ast.Add):
            return sp.Add(left, right)
        if isinstance(operator, ast.Sub):
            return sp.Add(left, sp.Mul(-1, right))
        if isinstance(operator, ast.Mult):
            return sp.Mul(left, right)
        if isinstance(operator, ast.Div):
            return sp.Mul(left, sp.Pow(right, -1))
        if isinstance(operator, ast.FloorDiv):
            return sp.floor(sp.Mul(left, sp.Pow(right, -1)))
        if isinstance(operator, ast.Mod):
            return sp.Mod(left, right)
        if isinstance(operator, ast.Pow):
            return sp.Pow(left, right)
        raise UnsupportedExpression(
            "unsupported_syntax",
            "Operador binario no soportado en una cota de ciclo.",
        )

    # ------------------------------------------------------------------
    # Mutation and early-exit checks
    # ------------------------------------------------------------------
    def _bound_names(self, node: ast.AST) -> set[str]:
        names: set[str] = set()
        for child in ast.walk(node):
            if isinstance(child, ast.Name) and isinstance(child.ctx, ast.Load):
                names.add(child.id)
        return names

    def _mutated_names(self, statements: list[ast.stmt]) -> set[str]:
        names: set[str] = set()

        class Visitor(ast.NodeVisitor):
            def visit_FunctionDef(self, node: ast.FunctionDef) -> None:
                return

            def visit_AsyncFunctionDef(self, node: ast.AsyncFunctionDef) -> None:
                return

            def visit_ClassDef(self, node: ast.ClassDef) -> None:
                return

            def visit_Lambda(self, node: ast.Lambda) -> None:
                return

            def visit_Assign(self, node: ast.Assign) -> None:
                for target in node.targets:
                    names.update(self._target_names(target))
                self.generic_visit(node)

            def visit_AnnAssign(self, node: ast.AnnAssign) -> None:
                names.update(self._target_names(node.target))
                self.generic_visit(node)

            def visit_AugAssign(self, node: ast.AugAssign) -> None:
                names.update(self._target_names(node.target))
                self.generic_visit(node)

            def visit_NamedExpr(self, node: ast.NamedExpr) -> None:
                names.update(self._target_names(node.target))
                self.generic_visit(node)

            def visit_For(self, node: ast.For) -> None:
                names.update(self._target_names(node.target))
                self.generic_visit(node)

            def _target_names(self, target: ast.AST) -> set[str]:
                result: set[str] = set()
                for child in ast.walk(target):
                    if isinstance(child, ast.Name) and isinstance(child.ctx, ast.Store):
                        result.add(child.id)
                return result

        visitor = Visitor()
        for statement in statements:
            visitor.visit(statement)
        return names

    def _appended_collection_counts(self, statements: list[ast.stmt]) -> dict[str, int]:
        counts: dict[str, int] = {}

        class Visitor(ast.NodeVisitor):
            def visit_FunctionDef(self, node: ast.FunctionDef) -> None:
                return

            def visit_AsyncFunctionDef(self, node: ast.AsyncFunctionDef) -> None:
                return

            def visit_ClassDef(self, node: ast.ClassDef) -> None:
                return

            def visit_Lambda(self, node: ast.Lambda) -> None:
                return

            def visit_Call(self, node: ast.Call) -> None:
                if (
                    isinstance(node.func, ast.Attribute)
                    and node.func.attr in {"append", "add", "insert"}
                    and isinstance(node.func.value, ast.Name)
                ):
                    name = node.func.value.id
                    counts[name] = counts.get(name, 0) + 1
                self.generic_visit(node)

        visitor = Visitor()
        for statement in statements:
            visitor.visit(statement)
        return counts

    def _early_exit_kinds(self, statements: list[ast.stmt]) -> set[str]:
        kinds: set[str] = set()

        class Visitor(ast.NodeVisitor):
            def visit_FunctionDef(self, node: ast.FunctionDef) -> None:
                return

            def visit_AsyncFunctionDef(self, node: ast.AsyncFunctionDef) -> None:
                return

            def visit_ClassDef(self, node: ast.ClassDef) -> None:
                return

            def visit_Lambda(self, node: ast.Lambda) -> None:
                return

            def visit_Break(self, node: ast.Break) -> None:
                kinds.add("break")

            def visit_Continue(self, node: ast.Continue) -> None:
                kinds.add("continue")

            def visit_Return(self, node: ast.Return) -> None:
                kinds.add("return")

        visitor = Visitor()
        for statement in statements:
            visitor.visit(statement)
        return kinds

    # ------------------------------------------------------------------
    # Symbols, inputs and family inference
    # ------------------------------------------------------------------
    def _get_symbol(self, name: str) -> sp.Symbol:
        if name in self.symbols:
            return self.symbols[name]
        symbol = sp.Symbol(name, integer=True, nonnegative=True)
        self.symbols[name] = symbol
        self.symbol_order.append(name)
        return symbol

    def _get_local_symbol(self, name: str) -> sp.Symbol:
        if name in self.symbols:
            return self.symbols[name]
        symbol = sp.Symbol(name, integer=True)
        self.symbols[name] = symbol
        self.symbol_order.append(name)
        return symbol

    def _length_symbol(self, name: str) -> sp.Symbol:
        symbol_name = f"len_{name}"
        return self._get_symbol(symbol_name)

    def _register_input(self, name: str, description: str, source_type: str) -> None:
        self._get_symbol(name)
        if source_type in {"collection", "string"}:
            self.collection_names.add(name)
        elif source_type == "matrix":
            self.matrix_names.add(name)
        if not any(item["symbol"] == name for item in self.input_order):
            self.input_order.append(
                {"symbol": name, "description": description, "sourceType": source_type}
            )

    def _infer_parameter(self, name: str) -> tuple[str, str]:
        lowered = name.lower()
        if any(token in lowered for token in ("matrix", "grid", "table", "board", "maze")):
            return (f"Matriz de entrada {name}.", "matrix")
        if any(
            token in lowered
            for token in ("text", "string", "word", "sentence", "phrase", "palabra", "texto", "cadena")
        ):
            return (f"Cadena de entrada {name}.", "string")
        if any(
            token in lowered
            for token in (
                "arr",
                "items",
                "values",
                "nums",
                "numbers",
                "array",
                "list",
                "collection",
                "data",
                "seq",
                "heap",
                "stack",
                "queue",
            )
        ) or lowered.endswith("s"):
            return (f"Colección de entrada {name}.", "collection")
        return (f"Parámetro escalar de entrada {name}.", "scalar")

    def _final_input_parameters(self) -> list[dict[str, str]]:
        used = {symbol.name for symbol in self._used_symbols(self.result_expression)}
        result: list[dict[str, str]] = []
        registered = {item["symbol"]: item for item in self.input_order}

        for name in self.symbol_order:
            if name.startswith("len_"):
                base = name[4:]
                description = f"Longitud de la colección {base}."
                source_type = "scalar"
            elif name in registered:
                item = registered[name]
                description = item["description"]
                source_type = item["sourceType"]
            elif name in used:
                description = f"Símbolo inferido del código: {name}."
                source_type = "scalar"
            else:
                continue

            if name not in used and name in registered and registered[name]["sourceType"] in {"collection", "matrix"}:
                continue
            if name not in used and name.startswith("len_"):
                continue

            result.append(
                {"symbol": name, "description": description, "sourceType": source_type}
            )

        for item in self.input_order:
            if any(entry["symbol"] == item["symbol"] for entry in result):
                continue
            if item["sourceType"] in {"collection", "matrix"}:
                continue
            result.append(item)

        return result

    def _used_symbols(self, expression: sp.Expr) -> list[sp.Symbol]:
        try:
            return sorted(expression.free_symbols, key=lambda item: item.name)
        except Exception:
            return []

    def _infer_family(self, statements: list[ast.stmt]) -> str:
        loop_depth = 0
        has_conditional = False

        def walk(nodes: list[ast.stmt], depth: int) -> int:
            nonlocal has_conditional
            maximum = depth
            for node in nodes:
                if isinstance(node, ast.For):
                    maximum = max(maximum, walk(node.body, depth + 1))
                elif isinstance(node, ast.If):
                    has_conditional = True
                    maximum = max(maximum, walk(node.body, depth))
                    maximum = max(maximum, walk(node.orelse, depth))
                elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                    continue
            return maximum

        loop_depth = walk(statements, 0)
        if loop_depth >= 2:
            return "nested_loops"
        if loop_depth == 1:
            return "single_loop"
        if has_conditional:
            return "branching"
        return "straight_line"

    def _target_name(self, target: ast.AST) -> str | None:
        if isinstance(target, ast.Name):
            return target.id
        return None

    # ------------------------------------------------------------------
    # Block bookkeeping
    # ------------------------------------------------------------------
    def _new_block(
        self,
        kind: str,
        label: str,
        span: dict[str, int],
        parent_id: str | None,
    ) -> str:
        if len(self.blocks) >= MAX_BLOCKS:
            raise ValueError("The analyzed source exceeds the maximum number of blocks")
        block_id = (
            f"blk:{kind}:{span['startLine']}:{span['startCol']}:"
            f"{span['endLine']}:{span['endCol']}:{self._block_counter}"
        )
        self._block_counter += 1
        block: dict[str, Any] = {
            "blockId": block_id,
            "parentId": parent_id,
            "childrenIds": [],
            "kind": kind,
            "label": label[:300],
            "sourceSpan": span,
            "unitCostExpression": "0",
            "frequencyExpression": "1",
            "rawExpression": "0",
            "simplifiedExpression": "0",
            "expandedExpression": "0",
            "spaceExpression": "0",
            "isExact": True,
            "assumptions": [],
        }
        self.blocks.append(block)
        self.block_index[block_id] = block
        if parent_id is not None and parent_id in self.block_index:
            self.block_index[parent_id]["childrenIds"].append(block_id)
        return block_id

    def _set_block_cost(
        self,
        block_id: str,
        unit: sp.Expr,
        frequency: sp.Expr,
        raw: sp.Expr | str,
        simplified: sp.Expr,
        space: sp.Expr,
        is_exact: bool,
        assumptions: list[str],
    ) -> None:
        block = self.block_index[block_id]
        simplified_expr = _safe_simplify(simplified)
        expanded = _safe_expand(simplified_expr)
        block["unitCostExpression"] = _expr_string(unit)
        block["frequencyExpression"] = _expr_string(frequency)
        block["rawExpression"] = raw if isinstance(raw, str) else _expr_string(raw)
        block["simplifiedExpression"] = _expr_string(simplified_expr)
        block["expandedExpression"] = _expr_string(expanded)
        block["spaceExpression"] = _expr_string(_safe_simplify(space))
        block["isExact"] = is_exact and block_id not in self.unsupported_block_ids
        block["assumptions"] = assumptions

    def _set_unknown_block(self, block_id: str, frequency: sp.Expr) -> None:
        block = self.block_index[block_id]
        block["unitCostExpression"] = "unknown"
        block["frequencyExpression"] = _expr_string(frequency) if frequency is not None else "unknown"
        block["rawExpression"] = "unknown"
        block["simplifiedExpression"] = "unknown"
        block["expandedExpression"] = "unknown"
        block["spaceExpression"] = "unknown"
        block["isExact"] = False

    def _ensure_span(self, block_id: str, span: dict[str, int]) -> None:
        self.block_index[block_id]["sourceSpan"] = span

    def _set_block_label(self, block_id: str, label: str) -> None:
        self.block_index[block_id]["label"] = label[:300]

    def _next_index_symbol(self) -> sp.Symbol:
        symbol = sp.Symbol(f"k{self._index_counter}", integer=True, nonnegative=True)
        self._index_counter += 1
        return symbol

    def _add_unsupported(
        self,
        block_id: str,
        reason: str,
        detail: str,
        span: dict[str, int],
    ) -> None:
        self.unsupported_block_ids.add(block_id)
        if block_id in self.block_index:
            self.block_index[block_id]["isExact"] = False
        item = {
            "blockId": block_id,
            "reason": reason,
            "detail": detail[:500],
            "sourceSpan": span,
        }
        if item not in self.unsupported:
            self.unsupported.append(item)

    def _statement_label(self, statement: ast.stmt) -> str:
        try:
            text = ast.get_source_segment(self.source, statement) or ast.unparse(statement)
        except Exception:
            text = type(statement).__name__
        text = " ".join(text.strip().split())
        return text[:300] or type(statement).__name__


def _safe_simplify(expression: sp.Expr) -> sp.Expr:
    try:
        return sp.simplify(expression)
    except Exception:
        return expression


def _safe_expand(expression: sp.Expr) -> sp.Expr:
    try:
        return sp.expand(expression)
    except Exception:
        return expression


def _expr_string(expression: sp.Expr) -> str:
    if expression is None:
        return "unknown"
    try:
        return str(sp.simplify(expression))
    except Exception:
        return str(expression)


def _asymptotic(expression: sp.Expr, symbols: list[sp.Symbol]) -> str:
    simplified = _safe_simplify(expression)
    if simplified == 0:
        return "O(1)"
    if not symbols:
        return "O(1)"
    # Max/Min are useful for exact costs but block polynomial classification.
    # Replacing Max(a, b) by a + b preserves the asymptotic upper bound.
    if simplified.has(sp.Max):
        simplified = simplified.replace(
            lambda item: isinstance(item, sp.Max),
            lambda item: sp.Add(*item.args),
        )
    try:
        polynomial = sp.Poly(simplified, *symbols)
        terms = polynomial.terms()
        if not terms:
            return "O(1)"
        degree = max(sum(monomial) for monomial, _ in terms)
        parts: list[str] = []
        for monomial, coefficient in terms:
            if sum(monomial) != degree:
                continue
            factors: list[str] = []
            for symbol, exponent in zip(symbols, monomial):
                if exponent == 0:
                    continue
                factors.append(symbol.name if exponent == 1 else f"{symbol.name}**{exponent}")
            term = "*".join(factors) if factors else "1"
            if term not in parts:
                parts.append(term)
        return f"O({' + '.join(parts)})"
    except Exception:
        return f"O({_expr_string(simplified)})"


def main() -> None:
    try:
        raw_request = sys.stdin.read()
        request = json.loads(raw_request)
        if not isinstance(request, dict):
            raise ValueError("The analyzer request must be a JSON object")
        code = request.get("code")
        if not isinstance(code, str) or not code.strip():
            raise ValueError("The analyzer request requires a non-empty 'code' string")
        function_name = request.get("functionName")
        problem_family = request.get("problemFamily")
        provided_inputs = request.get("inputParameters")

        analyzer = MathAnalyzer(
            source=code,
            function_name=function_name if isinstance(function_name, str) else None,
            problem_family=problem_family if isinstance(problem_family, str) else None,
            provided_inputs=provided_inputs if isinstance(provided_inputs, list) else None,
        )
        result = analyzer.analyze()
        print(json.dumps(result, ensure_ascii=False))
    except SyntaxError as error:
        payload = {
            "error": f"SyntaxError: {error.msg} (line {error.lineno}, column {error.offset})"
        }
        print(json.dumps(payload, ensure_ascii=False))
        sys.exit(2)
    except Exception as error:  # noqa: BLE001 - protocol boundary
        payload = {"error": f"{type(error).__name__}: {error}"}
        print(json.dumps(payload, ensure_ascii=False))
        print(traceback.format_exc(), file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
