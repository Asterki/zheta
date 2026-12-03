# Python line/block profiling and traced memory

The backend can profile a submitted Python function by line and by block, and
report the peak memory tracked by Python's `tracemalloc`. It complements the
uninstrumented runner (`E01`) and block instrumentation (`B01`) with the
coordinated profiling/traced-memory concern (`E02`).

The three measurements are deliberately separate:

1. **Baseline** — uninstrumented function-call wall time.
2. **Profiling** — line events and attributed time, with `sys.settrace`.
3. **Memory** — peak traced allocations, with `tracemalloc`.

Each phase runs in its own CPython child process, one process per phase and test
case. User code never runs inside the Node.js API process. Baseline, profiling,
and memory durations are reported separately and must not be added into one
total.

## Endpoint

```http
POST /api/python-profilings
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

The response uses the shared envelope and includes normal baseline test results,
the original-source block map, per-line metrics, per-block aggregates, traced
memory, and tool/units/limitation metadata. The following example is abridged:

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
        "durationMs": 0.0032
      }
    ],
    "summary": {
      "total": 1,
      "passed": 1,
      "failed": 0,
      "exceptions": 0,
      "timeouts": 0,
      "durationMs": 120.4
    },
    "blockMap": {
      "version": 1,
      "sourceHash": "<sha256 of the original source>",
      "sourceLineCount": 6,
      "rootBlockId": "blk:module:1:0:6:0:0",
      "blocks": [],
      "unsupportedConstructs": []
    },
    "runs": {
      "baseline": { "isolatedProcess": true, "tracing": false, "description": "..." },
      "profiling": { "isolatedProcess": true, "tracing": true, "description": "..." },
      "memory": { "isolatedProcess": true, "tracing": false, "description": "..." }
    },
    "tools": {
      "baseline": { "name": "time.perf_counter_ns", "unit": "nanoseconds", "description": "..." },
      "profiling": { "name": "sys.settrace", "unit": "nanoseconds", "description": "..." },
      "memory": { "name": "tracemalloc", "unit": "bytes", "description": "..." }
    },
    "units": {
      "lineHits": "count",
      "lineTime": "nanoseconds",
      "blockLineHits": "count",
      "blockTime": "nanoseconds",
      "tracedMemory": "bytes"
    },
    "memoryScope": {
      "tool": "tracemalloc",
      "unit": "bytes",
      "isProcessTotal": false,
      "description": "Peak traced Python allocations for the profiled call. This is not the total memory of the process, the container, or the host.",
      "includes": ["..."],
      "excludes": ["..."]
    },
    "limitations": ["..."],
    "cases": [
      {
        "index": 0,
        "name": "n=5",
        "baseline": { "durationNs": 3200, "timeUnit": "nanoseconds" },
        "profiling": {
          "status": "measured",
          "durationNs": 78400,
          "lineMetrics": [
            { "line": 2, "hits": 1, "selfTimeNs": 4500, "timeUnit": "nanoseconds" },
            { "line": 4, "hits": 15, "selfTimeNs": 27000, "timeUnit": "nanoseconds" },
            { "line": 5, "hits": 10, "selfTimeNs": 12100, "timeUnit": "nanoseconds" }
          ],
          "blocks": [
            {
              "blockId": "blk:for:4:8:5:22:3",
              "lineHits": { "direct": 10, "inclusive": 10 },
              "selfTimeNs": { "direct": 12100, "inclusive": 12100 },
              "timeUnit": "nanoseconds"
            }
          ],
          "totals": { "lineHits": 33, "selfTimeNs": 56800, "timeUnit": "nanoseconds" }
        },
        "memory": {
          "status": "measured",
          "peakTracedBytes": 372,
          "currentTracedBytes": 340,
          "unit": "bytes"
        }
      }
    ]
  }
}
```

`blockMap` is omitted when a valid AST could not be produced (for example a
syntax error). A phase can also be `skipped` when the baseline fails at the
process/protocol level, or `error` when that phase cannot produce its data. The
baseline result still classifies each test as `passed`, `failed`, `exception`, or
`timeout`.

## Separation of runs

Every test case executes three independent CPython child processes:

| Run | Tool | Tracing | Purpose |
| --- | --- | --- | --- |
| baseline | `time.perf_counter_ns` | no | Uninstrumented function-call wall time. |
| profiling | `sys.settrace` | yes | Line hits and exclusive attributed time. |
| memory | `tracemalloc` | no | Peak and current traced Python allocations. |

The phases do not share timing or memory state, and each phase re-imports the
submitted module. Top-level code therefore runs once per phase. If the baseline
phase times out, is killed for output overflow, or fails at the process/protocol
level, the profiling and memory phases are marked `skipped` instead of producing
misleading partial data.

The run durations are not additive: `baseline.durationNs`, the profiling
duration, and the memory phase duration measure different work under different
instrumentation. Only the function-call durations are compared; process startup,
module import, and result serialization are outside those values.

## Line metrics

`profiling.lineMetrics[]` contains entries for the original submitted source:

| Field | Unit | Meaning |
| --- | --- | --- |
| `line` | 1-based line | Original source line, never an instrumented copy. |
| `hits` | count | Number of `sys.settrace` line events for that line. |
| `selfTimeNs` | nanoseconds | Exclusive time attributed to the line. |
| `timeUnit` | literal | Always `"nanoseconds"`. |

Lines are **1-based**, matching Python's `ast` coordinates. The profiler attaches
`sys.settrace` to the original file before the function call and ignores frames
from other files, so entries map directly to the submitted source even though the
block map uses a static AST pass.

`selfTimeNs` is **exclusive** self time:

- When execution moves to a callee line, time before the transition is charged
  to the caller line; time inside the callee is charged to callee lines.
- When a call returns, the caller line becomes active again.
- Line values therefore do not overlap and can be summed to obtain the
  `selfTimeNs` total.

Important limits:

- `sys.settrace` adds substantial overhead. Profiling durations are diagnostic,
  not a benchmark baseline. Use `/api/python-runs` for performance tests.
- Only line events from the submitted file are traced. C functions execute
  without line events, so their time is charged to the calling source line.
- Compound-statement headers (`if`, `for`, `while`, `try`, ...) belong to the
  parent block. Their line events are reported in the parent, consistent with
  `B01`.
- A header and its suite can share one physical line. The line is then assigned
  to the deepest block range; a line event cannot be split between the header
  and the suite.
- Module import and module-level execution happen before tracing starts, so they
  are not part of line metrics.

## Block aggregation

Each `profiling.blocks[]` entry has `lineHits` and `selfTimeNs`, both with
`direct` and `inclusive` values:

- **Direct** values cover only line metrics owned by that block's suite.
- **Inclusive** values add every descendant block.

Block ranges are mapped from the original source. A line is assigned to the
deepest block whose `sourceRange` contains it. This preserves two rules:

1. A compound header stays in its parent block.
2. A statement inside a nested suite belongs to that nested block.

Nested blocks overlap in their inclusive values. **Never sum the inclusive
column** to compute a run total. `profiling.totals` always equals the sum of
direct values, and the root block's inclusive values equal those totals. In the
triangular example, summing inclusive values would count inner-loop work in the
inner block, the outer loop, the function, and the module; the total would be
inflated several times.

`profiling.totals` uses:

| Field | Unit | Meaning |
| --- | --- | --- |
| `lineHits` | count | Sum of direct line hits for the case. |
| `selfTimeNs` | nanoseconds | Sum of exclusive line time for the case. |
| `timeUnit` | literal | Always `"nanoseconds"`. |

The aggregation is validated in the backend: duplicate lines, lines beyond
`sourceLineCount`, unknown blocks, inconsistent tree depth, direct sums that do
not match line metrics, and root inclusive values that do not match the totals
are rejected as protocol errors.

## Traced memory

`cases[].memory` reports:

| Field | Unit | Meaning |
| --- | --- | --- |
| `peakTracedBytes` | bytes | Peak memory tracked by `tracemalloc` during the call. |
| `currentTracedBytes` | bytes | Tracked memory still allocated when tracing stops. |
| `unit` | literal | Always `"bytes"`. |

### Scope

`peakTracedBytes` is **not** the total memory of the process, the container, or
the host. It is the peak of allocations observed by Python's `tracemalloc`
allocator hooks, measured after module import and before result serialization.

Included:

- Python objects allocated through CPython's traced allocator during the
  profiled function call.

Excluded:

- Interpreter startup, module import, and code-object allocations.
- Memory allocated by C extensions outside `tracemalloc`'s tracking.
- Resident set size (RSS), container memory limits, and host memory.

The response exposes this explicitly with `memoryScope.isProcessTotal: false`
and the `includes` / `excludes` lists. Do not compare `peakTracedBytes` directly
with a process RSS metric, a container limit, or the `memoryLimitMb` resource
limit.

## Tools, units, and limitations

| Concern | Tool | Unit | Main limitation |
| --- | --- | --- | --- |
| Baseline time | `time.perf_counter_ns` | nanoseconds | Wall-clock time varies with host load; it is a reference, not a guarantee. |
| Line/block time | `sys.settrace` | nanoseconds | Tracer overhead is large; attributed time is diagnostic. |
| Traced memory | `tracemalloc` | bytes | Python allocations only; not RSS or process total. |

Additional limitations:

- Only the submitted source file is traced. Imported modules, C extensions,
  threads, and child processes are outside the profile.
- Async code is executed by the runner without driving an event loop; profiling
  follows the same synchronous execution model.
- Baseline, profiling, and memory runs re-import the module, so top-level side
  effects execute once per phase.
- The profiling process applies the same Python audit hook and resource limits as
  the standard runner.

## Isolation and temporary copies

Each test case gets a fresh `mkdtemp` workspace containing `source.py`, the
profiler harness, a copy of the block-map builder, and per-phase payload/result
files. The workspace is removed in a `finally` block.

Each phase follows the standard runner isolation model:

- a separate CPython child process (`-I -S -B -u -X utf8`);
- an environment allowlist instead of the API process environment;
- the Python audit hook blocks network access, process creation, native library
  loading, and filesystem access outside the workspace/stdlib;
- POSIX resource limits are applied on a best-effort basis;
- the process tree is killed on timeout or output overflow;
- the Docker socket and API secrets are never mounted or exposed.

The runner is defense-in-depth, not a security boundary. See
[pythonRunner.md](pythonRunner.md#deployment-hardening).

## Configuration

Profiling reuses the Python runner's binary, per-case limits, concurrency, and
queue timeout. The default block-map limit matches instrumentation, but it is
controlled independently. Two variables control it:

| Variable | Default | Description |
| --- | --- | --- |
| `PYTHON_PROFILING_MAX_BLOCKS` | `2000` | Maximum block map size. Larger programs fail block-map generation; line metrics can still be reported when the map is unavailable. |
| `PYTHON_PROFILING_MAX_TOTAL_MS` | `90000` | Global budget for one profiling request across all test cases and phases. |

Profiling always uses real CPython; `PYTHON_RUNNER_MODE=mock` does not apply to
this endpoint. The per-case `timeoutMs` is distributed across the three phases
with a fair-share rule so a slow baseline cannot starve profiling and memory.

## Tests

```bash
npm test --workspace @zheta/backend
```

The suite covers:

- a known hotspot (inner loop header) with exact line hits;
- per-line units, positive attributed time, and non-overlapping line totals;
- direct versus inclusive block aggregation and rejection of double-counted
  totals;
- compound-header mapping to the parent block;
- peak traced memory for an allocating function;
- `memoryScope.isProcessTotal === false`;
- separation metadata for baseline, profiling, and memory runs;
- duplicate/out-of-range line metrics and the HTTP route.

Real-CPython tests are skipped automatically when the configured Python binary
is unavailable.
