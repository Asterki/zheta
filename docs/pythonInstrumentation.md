# Python block instrumentation

The backend can execute a Python function from an **instrumented temporary copy**
of the submitted source and report how often each block ran. The original source
is never modified, and user code never runs inside the Node.js API process.

The contracts align three concerns from the project plan: execution (`E01`),
block events (`B01`), and the coordinated AST/block map (`M02`).

For per-line timing and traced memory, see
[pythonProfiling.md](pythonProfiling.md). Instrumentation counts events; profiling
measures exclusive time and does not reuse the instrumented execution.

## Endpoint

```http
POST /api/python-instrumentations
Content-Type: application/json
```

The request body is the same as `POST /api/python-runs`:

```json
{
  "code": "def triangular(n):\n    total = 0\n    for i in range(n):\n        for j in range(i):\n            total += 1\n    return total\n",
  "functionName": "triangular",
  "tests": [{ "name": "n=5", "args": [5], "expectedOutput": 10 }],
  "limits": { "timeoutMs": 5000 }
}
```

The response uses the shared envelope and includes normal test results, the
original-source block map, and one count set per test case. The following
example is abridged: `blockMap.blocks` and `cases[].blocks` only show one block.

```json
{
  "status": "success",
  "data": {
    "mode": "real",
    "pythonVersion": "Python 3.14.5",
    "limits": {
      "timeoutMs": 5000,
      "memoryLimitMb": 128,
      "maxProcesses": 16,
      "maxOutputBytes": 16384
    },
    "results": [
      {
        "index": 0,
        "name": "n=5",
        "status": "passed",
        "expectedOutput": 10,
        "actualOutput": 10,
        "stdout": "",
        "stderr": "",
        "durationMs": 0.45
      }
    ],
    "summary": {
      "total": 1,
      "passed": 1,
      "failed": 0,
      "exceptions": 0,
      "timeouts": 0,
      "durationMs": 15.2
    },
    "blockMap": {
      "version": 1,
      "sourceHash": "<sha256 of the original source>",
      "sourceLineCount": 6,
      "rootBlockId": "blk:module:1:0:6:0:0",
      "blocks": [
        {
          "blockId": "blk:function:1:0:6:16:1",
          "parentBlockId": "blk:module:1:0:6:0:0",
          "kind": "function",
          "nodeType": "FunctionDef",
          "suiteField": "body",
          "label": "function triangular",
          "depth": 1,
          "isAsync": false,
          "sourceRange": {
            "startLine": 2,
            "startColumn": 4,
            "endLine": 6,
            "endColumn": 16
          },
          "headerRange": {
            "startLine": 1,
            "startColumn": 0,
            "endLine": 6,
            "endColumn": 16
          }
        }
      ],
      "unsupportedConstructs": []
    },
    "cases": [
      {
        "index": 0,
        "name": "n=5",
        "totals": { "lineEvents": 19, "blockIterations": 17 },
        "blocks": [
          {
            "blockId": "blk:function:1:0:6:16:1",
            "lineEvents": { "direct": 3, "inclusive": 18 },
            "blockIterations": { "direct": 1, "inclusive": 16 }
          }
        ],
        "lineEventsByLine": [
          { "line": 1, "count": 1 },
          { "line": 2, "count": 1 },
          { "line": 3, "count": 1 },
          { "line": 4, "count": 5 },
          { "line": 5, "count": 10 },
          { "line": 6, "count": 1 }
        ],
        "instrumentationMs": 12.4,
        "executionMs": 0.45
      }
    ]
  }
}
```

`blockMap` is omitted when no valid AST could be produced (for example a syntax
error). Each result still reports the normal `exception` status.

## Mapping to the original source

- `sourceHash` is the SHA-256 of the original submitted code. It lets clients
  confirm that a block map belongs to the source they sent.
- Lines are **1-based** and columns are **0-based**, matching Python's `ast`
  coordinates.
- `headerRange` points at the construct that owns the suite (`def`, `for`, `if`,
  `except`, match pattern, and so on).
- `sourceRange` points at the statements in that suite in the original source.
- `nodeType` is the raw Python AST class (`Module`, `FunctionDef`, `For`,
  `ExceptHandler`, `match_case`, ...), and `suiteField` identifies which suite
  of that node is represented (`body`, `orelse`, or `finalbody`).
- Block identifiers are deterministic for a given source:
  `blk:<kind>:<startLine>:<startColumn>:<endLine>:<endColumn>:<ordinal>`.
  The module block uses `blk:module:1:0:<lineCount>:0:<ordinal>`.
- `parentBlockId` forms a lexical tree. A function body is a child of the block
  where the function is defined, even if the function is called later.

The instrumented Python file is written to a temporary workspace and then
removed. Because it is generated with `ast.unparse`, tracebacks point at the
instrumented copy, not at the original line numbers. Use `blockMap`,
`lineEventsByLine`, or the uninstrumented runner when exact traceback lines
matter.

## Counting model

Two dimensions are reported separately.

### 1. Line events versus block iterations

A **line event** is one execution of an original statement start. It is an
AST-statement event, not a CPython `sys.settrace` line event:

- A multi-line statement produces one line event per execution.
- A compound-statement header (`if`, `for`, `while`, `with`, `try`, ...) is a
  line event in its **parent** block.
- Statements in a suite belong to that suite's block, not to its parent.
- Docstrings and `from __future__` imports are excluded from line events so the
  module/function/class docstring and `__future__` semantics stay intact.
- `else` and `finally` clauses have no statement node of their own; they only
  contribute block iterations.

A **block iteration** is one entry into a suite:

| Block kind | Counted when |
| --- | --- |
| `module` | The module copy is loaded. |
| `function` | The function body is entered (once per call). |
| `class` | The class body is evaluated. |
| `for` / `while` | A loop body iteration starts. |
| `if` / `else` | A branch body starts. |
| `forElse` / `whileElse` / `tryElse` | The corresponding `else` suite starts. |
| `with` | The `with` body starts. |
| `try` | The `try` suite starts. |
| `except` | An exception handler body starts. |
| `finally` | The `finally` suite starts. |
| `matchCase` | A match case body starts. |

### 2. Direct versus inclusive counts

For each block:

- **Direct** counts only events that belong to that block's own suite.
- **Inclusive** counts the block's direct events plus every descendant block's
  events.

Nested blocks therefore overlap in their inclusive values. **Never sum
inclusive values** to compute a run total. `cases[].totals` always equals the
sum of direct values for that case, and the root block's inclusive values equal
those totals.

For the triangular example with `n = 5`:

| Block | Direct block iterations | Inclusive block iterations |
| --- | --- | --- |
| inner `for` body | `5 * 4 / 2 = 10` | `10` |
| outer `for` body | `5` | `5 + 10 = 15` |
| function body | `1` | `1 + 15 = 16` |
| module | `1` | `1 + 16 = 17` |

`totals.blockIterations` is `17` (the sum of direct values), not the sum of the
inclusive column.

## Supported Python constructs

The instrumenter uses `ast.unparse`, so it requires **Python 3.9 or newer**;
`match` support requires Python 3.10 or newer. It supports ordinary synchronous
Python 3 code:

- modules, functions, nested functions, classes, and methods;
- `if` / `elif` / `else`, including single-line suites;
- `for` / `while` with optional `else`;
- `with`, `try` / `except` / `else` / `finally`, including `except*`;
- `match` / `case`;
- decorators (the decorated function body is counted; decorator expressions
  execute in the enclosing block);
- docstrings are preserved, and results are expected to match the uninstrumented
  runner for supported examples.

## Unsupported or partial constructs

These constructs are either not counted as blocks or not safely executed by the
runner. Detected static limitations are listed in
`blockMap.unsupportedConstructs`.

- **Comprehensions and generator expressions**: the enclosing statement gets a
  line event, but the internal iterations are not block events.
- **Lambdas**: the lambda body is not a block.
- **Async code**: `async def`, `async for`, `async with`, and `await` are
  instrumented syntactically, but the runner does not drive an event loop. An
  async function result is not awaited and is reported as an exception.
- **Generators**: block counters advance as the generator is consumed, but a
  returned generator object is not JSON serializable and is reported as an
  exception.
- **Dynamic code**: `exec` and `eval` payloads are not instrumented.
- **Imported module code, C extensions, threads, and child processes**: only the
  submitted source file is instrumented. Network and process creation remain
  blocked by the audit hook.
- **Metaclass/decorator internals**: code run by a metaclass or decorator is
  outside the instrumented source and is not attributed to a block.
- **Instrumentation internals**: two randomly named globals are injected into
  the module to collect counters. Do not depend on their names or mutate them
  from user code.
- **Source introspection**: `__file__`, `inspect.getsource`, traceback line
  numbers, and similar APIs observe the instrumented temporary copy rather than
  the original source.

## Isolation and temporary copies

Each test case gets a fresh `mkdtemp` workspace containing `source.py`,
`instrumented.py`, the harness, and its result file. The workspace is deleted in
a `finally` block.

Execution follows the same model as the Python runner:

- a separate CPython child process per test case (`-I -S -B -u -X utf8`);
- an environment allowlist instead of the API process environment;
- the Python audit hook blocks network access, process creation, native library
  loading, and filesystem access outside the workspace/stdlib;
- POSIX resource limits are applied on a best-effort basis;
- the process tree is killed on timeout or output overflow;
- the Docker socket and API secrets are never mounted or exposed.

The runner is defense-in-depth, not a security boundary. See
[pythonRunner.md](pythonRunner.md#deployment-hardening).

## Timings are not a benchmark baseline

Instrumentation changes the executed code and adds a counter call per statement
and per block entry. `instrumentationMs`, `executionMs`, `durationMs`, and the
run summary's `durationMs` may all be affected by instrumentation overhead.

**Never use instrumented timings as a benchmark baseline.** Use the uninstrumented
`POST /api/python-runs` endpoint for performance measurements. Instrumentation
overhead can also push a borderline case into its timeout; raise `timeoutMs` for
observability runs when needed.

## Configuration

Instrumentation reuses the Python runner's binary, per-case limits,
concurrency, and queue timeout. Two additional variables control it:

| Variable | Default | Description |
| --- | --- | --- |
| `PYTHON_INSTRUMENTATION_MAX_BLOCKS` | `2000` | Maximum block map size. Larger programs fail with `InstrumentationLimitExceeded`. |
| `PYTHON_INSTRUMENTATION_MAX_TOTAL_MS` | `60000` | Global budget for one instrumentation request. |

Instrumentation always uses real CPython; `PYTHON_RUNNER_MODE=mock` does not
apply to this endpoint.

## Tests

```bash
npm test --workspace @zheta/backend
```

The suite covers the triangular nested-loop formula, preserved results for
supported examples (including docstrings and single-line suites), direct versus
inclusive counts, the no-duplicate-totals invariant, unknown block identifiers,
unsupported-construct reporting, and the HTTP route. Real-CPython tests are
skipped automatically when the configured Python binary is unavailable.
