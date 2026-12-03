import { PYTHON_RUNTIME_SOURCE } from "../pythonRunner/pythonRuntimeSource";

export const PYTHON_INSTRUMENTER_SOURCE = String.raw`import ast
import hashlib

TRY_NODES = (ast.Try,)
if hasattr(ast, "TryStar"):
    TRY_NODES = TRY_NODES + (ast.TryStar,)

MATCH_NODE = getattr(ast, "Match", None)


class InstrumentationLimitExceeded(Exception):
    pass


def location_node(node):
    if hasattr(node, "lineno"):
        return node

    pattern = getattr(node, "pattern", None)

    if pattern is not None and hasattr(pattern, "lineno"):
        return pattern

    return node


def source_range(node):
    node = location_node(node)
    start_line = max(1, int(getattr(node, "lineno", 1) or 1))
    start_column = max(0, int(getattr(node, "col_offset", 0) or 0))
    end_line = max(start_line, int(getattr(node, "end_lineno", start_line) or start_line))
    end_column = max(0, int(getattr(node, "end_col_offset", start_column) or start_column))
    return {
        "startLine": start_line,
        "startColumn": start_column,
        "endLine": end_line,
        "endColumn": end_column,
    }


def suite_range(statements, fallback_node):
    if not statements:
        return source_range(fallback_node)

    first = statements[0]
    last = statements[-1]
    start_line = max(1, int(getattr(first, "lineno", 1) or 1))
    start_column = max(0, int(getattr(first, "col_offset", 0) or 0))
    end_line = max(start_line, int(getattr(last, "end_lineno", start_line) or start_line))
    end_column = max(0, int(getattr(last, "end_col_offset", start_column) or start_column))
    return {
        "startLine": start_line,
        "startColumn": start_column,
        "endLine": end_line,
        "endColumn": end_column,
    }


def is_docstring(statement):
    return (
        isinstance(statement, ast.Expr)
        and isinstance(statement.value, ast.Constant)
        and isinstance(statement.value.value, str)
    )


def is_future_import(statement):
    return isinstance(statement, ast.ImportFrom) and statement.module == "__future__"


def block_label(kind, owner):
    if kind == "module":
        return "module"

    name = getattr(owner, "name", None)

    if kind in ("function", "class") and name:
        return "%s %s" % (kind, name)

    line = source_range(owner)["startLine"]

    if kind in ("forElse", "whileElse", "tryElse"):
        return "else of %s at line %d" % (kind[:-4], line)

    if kind == "matchCase":
        return "match case at line %d" % line

    return "%s at line %d" % (kind, line)


class Instrumenter:
    def __init__(self, source, max_blocks, hit_name, line_name):
        self.source = source
        self.max_blocks = max_blocks
        self.hit_name = hit_name
        self.line_name = line_name
        self.source_line_count = max(1, len(source.splitlines()))
        self.blocks = []
        self.ordinal = 0

    def call_statement(self, name, values, location):
        call = ast.Call(
            func=ast.Name(id=name, ctx=ast.Load()),
            args=[ast.Constant(value=value) for value in values],
            keywords=[],
        )
        statement = ast.Expr(value=call)

        if location is not None and hasattr(location, "lineno"):
            ast.copy_location(call, location)
            ast.copy_location(statement, location)

        return statement

    def block_hit(self, block, statements, owner):
        location = statements[0] if statements else location_node(owner)
        return self.call_statement(self.hit_name, [block["blockId"]], location)

    def line_event(self, block, statement):
        return self.call_statement(
            self.line_name,
            [block["blockId"], int(statement.lineno)],
            statement,
        )

    def new_block(
        self,
        kind,
        owner,
        statements,
        parent_block,
        suite_field,
        is_async,
        source_override,
    ):
        if len(self.blocks) >= self.max_blocks:
            raise InstrumentationLimitExceeded(
                "the program exceeds the %d block instrumentation limit" % self.max_blocks
            )

        ordinal = self.ordinal
        self.ordinal += 1

        if kind == "module":
            header = {
                "startLine": 1,
                "startColumn": 0,
                "endLine": self.source_line_count,
                "endColumn": 0,
            }
            source = dict(header)
            block_id = "blk:module:1:0:%d:0:%d" % (self.source_line_count, ordinal)
        else:
            header = source_range(owner)
            source = source_override or suite_range(statements, owner)
            block_id = "blk:%s:%d:%d:%d:%d:%d" % (
                kind,
                header["startLine"],
                header["startColumn"],
                header["endLine"],
                header["endColumn"],
                ordinal,
            )

        parent_id = None if parent_block is None else parent_block["blockId"]
        depth = 0 if parent_block is None else parent_block["depth"] + 1
        block = {
            "blockId": block_id,
            "parentBlockId": parent_id,
            "kind": kind,
            "nodeType": type(owner).__name__,
            "suiteField": suite_field,
            "label": block_label(kind, owner),
            "depth": depth,
            "isAsync": bool(is_async),
            "sourceRange": source,
            "headerRange": header,
        }
        self.blocks.append(block)
        return block

    def split_prefix(self, statements, kind):
        prefix = []
        index = 0

        if statements and is_docstring(statements[0]):
            prefix.append(statements[0])
            index = 1

        if kind == "module":
            while index < len(statements) and is_future_import(statements[index]):
                prefix.append(statements[index])
                index += 1

        return prefix, statements[index:]

    def build_suite(
        self,
        statements,
        kind,
        owner,
        parent_block,
        suite_field="body",
        is_async=False,
        source_override=None,
    ):
        block = self.new_block(
            kind,
            owner,
            statements,
            parent_block,
            suite_field,
            is_async,
            source_override,
        )
        prefix, rest = self.split_prefix(statements, kind)
        body = list(prefix)
        body.append(self.block_hit(block, rest, owner))

        for statement in rest:
            body.append(self.line_event(block, statement))
            body.append(self.instrument_statement(statement, block))

        return body, block

    def build_optional_suite(
        self,
        statements,
        kind,
        owner,
        parent_block,
        suite_field="orelse",
        is_async=False,
    ):
        if not statements:
            return [], None

        return self.build_suite(
            statements,
            kind,
            owner,
            parent_block,
            suite_field,
            is_async,
        )

    def instrument_statement(self, statement, parent_block):
        if isinstance(statement, ast.FunctionDef):
            statement.body, _ = self.build_suite(
                statement.body,
                "function",
                statement,
                parent_block,
            )
        elif isinstance(statement, ast.AsyncFunctionDef):
            statement.body, _ = self.build_suite(
                statement.body,
                "function",
                statement,
                parent_block,
                is_async=True,
            )
        elif isinstance(statement, ast.ClassDef):
            statement.body, _ = self.build_suite(
                statement.body,
                "class",
                statement,
                parent_block,
            )
        elif isinstance(statement, ast.If):
            statement.body, _ = self.build_suite(statement.body, "if", statement, parent_block)
            statement.orelse, _ = self.build_optional_suite(
                statement.orelse,
                "else",
                statement,
                parent_block,
            )
        elif isinstance(statement, ast.For):
            statement.body, _ = self.build_suite(statement.body, "for", statement, parent_block)
            statement.orelse, _ = self.build_optional_suite(
                statement.orelse,
                "forElse",
                statement,
                parent_block,
            )
        elif isinstance(statement, ast.AsyncFor):
            statement.body, _ = self.build_suite(
                statement.body,
                "for",
                statement,
                parent_block,
                is_async=True,
            )
            statement.orelse, _ = self.build_optional_suite(
                statement.orelse,
                "forElse",
                statement,
                parent_block,
                is_async=True,
            )
        elif isinstance(statement, ast.While):
            statement.body, _ = self.build_suite(statement.body, "while", statement, parent_block)
            statement.orelse, _ = self.build_optional_suite(
                statement.orelse,
                "whileElse",
                statement,
                parent_block,
            )
        elif isinstance(statement, ast.With):
            statement.body, _ = self.build_suite(statement.body, "with", statement, parent_block)
        elif isinstance(statement, ast.AsyncWith):
            statement.body, _ = self.build_suite(
                statement.body,
                "with",
                statement,
                parent_block,
                is_async=True,
            )
        elif isinstance(statement, TRY_NODES):
            statement.body, _ = self.build_suite(statement.body, "try", statement, parent_block)

            for handler in statement.handlers:
                handler.body, _ = self.build_suite(
                    handler.body,
                    "except",
                    handler,
                    parent_block,
                )

            statement.orelse, _ = self.build_optional_suite(
                statement.orelse,
                "tryElse",
                statement,
                parent_block,
            )
            statement.finalbody, _ = self.build_optional_suite(
                statement.finalbody,
                "finally",
                statement,
                parent_block,
                suite_field="finalbody",
            )
        elif MATCH_NODE is not None and isinstance(statement, MATCH_NODE):
            for case in statement.cases:
                case.body, _ = self.build_suite(
                    case.body,
                    "matchCase",
                    case,
                    parent_block,
                )

        return statement

    def collect_unsupported(self, tree):
        found = []

        def add(message):
            if message not in found:
                found.append(message)

        for node in ast.walk(tree):
            if isinstance(node, (ast.ListComp, ast.SetComp, ast.DictComp, ast.GeneratorExp)):
                add(
                    "comprehension at line %d: iterations are not counted as block events"
                    % node.lineno
                )
            elif isinstance(node, ast.Lambda):
                add("lambda at line %d: lambda bodies are not counted as block events" % node.lineno)
            elif isinstance(node, ast.AsyncFunctionDef):
                add(
                    "async function at line %d: async results are not awaited by the runner"
                    % node.lineno
                )
            elif isinstance(node, ast.AsyncFor):
                add("async for at line %d: iteration counting depends on the event loop" % node.lineno)
            elif isinstance(node, ast.AsyncWith):
                add("async with at line %d: entry counting depends on the event loop" % node.lineno)
            elif (
                isinstance(node, ast.Call)
                and isinstance(node.func, ast.Name)
                and node.func.id in ("exec", "eval")
            ):
                add("dynamic code at line %d: exec/eval code is not instrumented" % node.lineno)

        return found

    def analyze(self):
        tree = ast.parse(self.source, filename="solution.py")
        unsupported = self.collect_unsupported(tree)
        body, module_block = self.build_suite(tree.body, "module", tree, None)
        tree.body = body
        block_map = {
            "version": 1,
            "sourceHash": hashlib.sha256(self.source.encode("utf-8")).hexdigest(),
            "sourceLineCount": self.source_line_count,
            "rootBlockId": module_block["blockId"],
            "blocks": self.blocks,
            "unsupportedConstructs": unsupported,
        }
        return tree, block_map

    def run(self):
        tree, block_map = self.analyze()
        ast.fix_missing_locations(tree)
        instrumented = "# instrumented copy generated by Zheta\n" + ast.unparse(tree) + "\n"
        return instrumented, block_map


def instrument_source(source, max_blocks, hit_name, line_name):
    return Instrumenter(source, max_blocks, hit_name, line_name).run()


def build_block_map(source, max_blocks):
    instrumenter = Instrumenter(
        source,
        max_blocks,
        "__zheta_block_map_hit__",
        "__zheta_block_map_line__",
    )
    _, block_map = instrumenter.analyze()
    return block_map


def main():
    with open(sys.argv[1], "r", encoding="utf-8") as handle:
        payload = json.load(handle)

    workspace = os.getcwd()
    result_path = payload["resultPath"]
    limits = payload.get("limits", {})
    max_blocks = int(payload.get("maxBlocks", 2000))
    block_hits = {}
    line_hits = {}
    line_hits_by_line = {}
    instrumentation_started = time.perf_counter()
    result = {
        "status": "exception",
        "durationMs": 0.0,
        "instrumentationMs": 0.0,
        "executionMs": 0.0,
    }

    try:
        with open(payload["codePath"], "r", encoding="utf-8", newline="") as handle:
            source = handle.read()

        token = os.urandom(8).hex()
        hit_name = "__zheta_%s_hit__" % token
        line_name = "__zheta_%s_line__" % token
        instrumented_source, block_map = instrument_source(
            source,
            max_blocks,
            hit_name,
            line_name,
        )

        with open(payload["instrumentedPath"], "w", encoding="utf-8") as handle:
            handle.write(instrumented_source)

        result["blockMap"] = block_map
        result["instrumentationMs"] = max(
            0.0,
            (time.perf_counter() - instrumentation_started) * 1000.0,
        )

        def hit(block_id):
            block_hits[block_id] = block_hits.get(block_id, 0) + 1

        def line(block_id, line_number):
            line_hits[block_id] = line_hits.get(block_id, 0) + 1
            source_line = int(line_number)
            line_hits_by_line[source_line] = line_hits_by_line.get(source_line, 0) + 1

        install_resource_limits(limits)
        stdlib_roots = {os.path.abspath(os.path.dirname(os.__file__))}
        install_audit_hook(workspace, stdlib_roots)
        sys.path.insert(0, workspace)

        execution_started = time.perf_counter()

        try:
            module_name = "zheta_instrumented_%s" % os.urandom(8).hex()
            module = create_module(
                module_name,
                payload["instrumentedPath"],
                {hit_name: hit, line_name: line},
            )
            function = getattr(module, payload["functionName"])
            arguments = payload.get("args") or []
            actual = function(*arguments)
            ensure_serializable(actual)
            result["actualOutput"] = actual
            result["status"] = "success"
        except BaseException as error:
            result["status"] = "exception"
            result["error"] = {
                "type": type(error).__name__,
                "message": safe_message(error),
                "traceback": traceback.format_exc()[:MAX_TRACEBACK_CHARS],
            }

        result["executionMs"] = max(0.0, (time.perf_counter() - execution_started) * 1000.0)
        result["durationMs"] = result["executionMs"]
        result["counts"] = {
            "blockIterations": block_hits,
            "lineEvents": line_hits,
            "lineEventsByLine": line_hits_by_line,
        }
    except BaseException as error:
        result["status"] = "exception"
        result["error"] = {
            "type": type(error).__name__,
            "message": safe_message(error),
            "traceback": traceback.format_exc()[:MAX_TRACEBACK_CHARS],
        }
        result["instrumentationMs"] = max(
            0.0,
            (time.perf_counter() - instrumentation_started) * 1000.0,
        )

        if "blockMap" in result:
            result["counts"] = {
                "blockIterations": block_hits,
                "lineEvents": line_hits,
                "lineEventsByLine": line_hits_by_line,
            }

    try:
        write_result(result_path, result)
    except BaseException:
        pass


if __name__ == "__main__":
    main()
`;

export const PYTHON_INSTRUMENTATION_HARNESS_SOURCE = String.raw`${PYTHON_RUNTIME_SOURCE}

${PYTHON_INSTRUMENTER_SOURCE}
`;
