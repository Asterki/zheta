# Python growth benchmarks

The backend collects reproducible growth measurements for a submitted Python
function. It complements the uninstrumented runner (`E01`), block instrumentation
(`B01`), and the profiling/traced-memory endpoint (`E02`) with the experimental
benchmark collector consumed by `M03`.

The collector is intentionally different from the profiling endpoints:

- It runs the submitted source unchanged. No count instrumentation, tracing, or
  instrumentation copy is added, so timings are not inflated by counters.
- It measures one function call per sample and repeats the call at increasing
  input sizes.
- It builds and copies inputs outside the timed region.
- It records environment metadata, median, variability, and truncations.
- It appends to a persisted experiment document instead of overwriting data when
  a later size is interrupted.

## Endpoints

```http
POST /api/python-benchmarks
Content-Type: application/json
```

```http
GET /api/python-benchmarks/:experimentId/export
```

The POST response and the GET export both use the shared response envelope. The
export is the POST document plus `exportedAt`, and is the stable format for
`M03`.

### Request

```json
{
  "experimentId": "growth-sorted-search",
  "problemId": "sorted-search",
  "code": "def contains(values, target):\n    return target in values\n",
  "functionName": "contains",
  "generator": { "kind": "shuffled-integers" },
  "seed": 42,
  "sizes": [1000, 2000, 4000, 8000],
  "families": [
    { "id": "distinct", "kind": "distinct" },
    { "id": "repeated", "kind": "repeated" }
  ],
  "repetitions": 5,
  "warmupRepetitions": 1,
  "limits": { "timeoutMs": 10000 }
}
```

- `sizes` must be strictly increasing and is limited to 12 entries per run.
- `families` is limited to two entries: one distinct and/or one repeated family.
- `repetitions` is 1–20; `warmupRepetitions` is 0–5.
- `limits` reuses the standard Python runner limits.
- A run of the same `experimentId` must keep the same code, problem, generator,
  seed, families, repetitions, and warmups. Different values return HTTP 409.
  The size ladder may grow across runs.

## Generators

The generator is preparation, never part of a sample. The harness builds the
argument list in the CPython child process before starting the timer.

Generator and size coordination is explicit: the caller supplies `problemId`,
`generator`, `seed`, and the increasing `sizes` ladder. There is no hidden
server-side per-problem table, so a problem owner can change its generator or
size ladder in the request and keep the choice recorded in the experiment.

| `generator.kind` | Argument | Determinism |
| --- | --- | --- |
| `ascending-integers` | `[0, 1, ..., size - 1]` | Independent of `seed`. |
| `descending-integers` | `[size - 1, ..., 1, 0]` | Independent of `seed`. |
| `shuffled-integers` | A seeded permutation of `[0, size)`. | `random.Random(seed)`. |
| `random-integers` | `size` seeded integers in `[0, maxValue)`; `maxValue` defaults to `size`. | `random.Random(seed)`. |
| `integer` | `[size * multiplier]`; `multiplier` defaults to `1`. | Independent of `seed`. |

The function receives one argument, the generated value. Use `integer` for
problems whose input size is a number rather than a list.

`seed` is part of the experiment identity. The same request and seed produce the
same inputs on the same CPython version. `random.Random` is stable for the
documented generators, but reproducibility across Python versions is not
guaranteed by the language.

## Input families

A family is an explicit statement about how repetition inputs relate:

| Family kind | Seed rule | Intended use |
| --- | --- | --- |
| `distinct` | Warmup `i` uses `seed + i`; measured repetition `r` uses `seed + warmups + r`. | Average over different inputs at the same size. |
| `repeated` | Every warmup and measured repetition uses `seed`. | Isolate execution variance with equivalent inputs. |

The family is not inferred from the generator. A generator that ignores the seed
(`ascending-integers`, `descending-integers`, `integer`) produces identical
content in both families even though the distinct family derives different seeds.
Use a seeded generator (`shuffled-integers` or `random-integers`) when content
must differ between distinct repetitions.

Every repetition receives a fresh `copy.deepcopy` of the generated arguments. The
copy happens before the timer starts. A solution that sorts, appends, reverses, or
otherwise mutates its argument therefore starts each call from an equivalent
input, including warmups, without charging the copy to the sample.

`inputHash` is the BLAKE2b digest of the canonical JSON argument list. Consumers
can verify that repeated samples share one hash and that distinct samples do not.
The hash is computed outside the timer.

## Samples and aggregates

Each sample records:

| Field | Unit | Meaning |
| --- | --- | --- |
| `familyId`, `familyKind` | — | Family that produced the sample. |
| `size` | generator-specific | Requested input size. |
| `repetition` | index | Measured repetition within that size and family. |
| `durationNs` | nanoseconds | Function-call wall time only. |
| `preparationNs` | nanoseconds | Argument generation, canonical hashing, and deep copy immediately before this sample. |
| `inputHash` | hex | Canonical argument digest. |

Durations use `time.perf_counter_ns` around the function call. Process startup,
module import, warmups, input generation, hashing, copying, result parsing, and
result serialization are outside `durationNs`. `preparationNs` is reported so the
excluded work remains visible; it is never added to a sample.

Aggregates are recomputed from all stored samples for each `(familyId, size)`
pair:

| Field | Meaning |
| --- | --- |
| `sampleCount` | Stored samples in the group, including samples from earlier runs. |
| `medianNs` | Median function-call duration. |
| `meanNs` | Arithmetic mean. |
| `minNs`, `maxNs` | Observed range. |
| `standardDeviationNs` | Population standard deviation. |
| `coefficientOfVariation` | `standardDeviationNs / meanNs`, `0` when the mean is `0`. |
| `distinctInputCount` | Number of unique `inputHash` values in the group. |

The response also includes `sizes` (successfully collected sizes) and
`status: "completed" | "truncated"`. `truncated` means at least one stored run
was interrupted; it does not invalidate samples collected before or after that
interruption.

## Environment metadata

`environment` records the host and runner context:

- platform, architecture, OS release, Node.js version, and CPython version;
- logical CPU count and total host memory;
- measurement timestamp;
- isolation flags:
  - `userCodeProcess: "isolated-python-process"`;
  - `countInstrumentation: "disabled"`;
  - `inputPreparationTimed: false`;
  - `inferenceExclusion: true`.

Host load is not captured as a controlled variable. Compare measurements taken
under similar conditions, and do not treat these values as a hardware guarantee.

## Limits and truncation

Each size runs in a fresh CPython child process. The process receives the standard
runner resource limits, an allowlisted environment, and the audit hook that blocks
network access, process creation, native library loading, and filesystem access
outside the workspace. User code never runs in the Node.js API process. The Docker
socket and API secrets are not exposed.

The collector stops at the first interrupted size and records a truncation:

| Reason | Meaning |
| --- | --- |
| `size-limit` | Requested size exceeds `BENCHMARK_MAX_INPUT_SIZE`. |
| `sample-limit` | Adding the repetitions would exceed `BENCHMARK_MAX_SAMPLES`. |
| `time-budget` | The request exhausted `BENCHMARK_MAX_TOTAL_MS`. |
| `timeout` | A size exceeded its per-process timeout. |
| `output-limit` | The child exceeded `maxOutputBytes`. |
| `resource-limit` | The child was killed by a signal or resource failure. |
| `exception` | The submitted code raised; the size produced no complete sample set. |
| `protocol-error` | The harness result was missing, malformed, or inconsistent. |

Truncations record `familyId`, `familyKind`, `size`, `reason`, `message`, and
`occurredAt`. Sizes after the truncated one are not attempted.

### Persistence and recovery

Experiment documents are stored as JSON under `BENCHMARK_DATA_DIR`. Samples are
append-only. The document is saved after every completed size and again after the
truncation is recorded, so an interrupted request keeps every sample already
collected. A later request with the same `experimentId` and configuration appends
more samples, and aggregates are recomputed over the full history.

The file store writes to a temporary file and replaces the previous document; if a
platform refuses replacement, the previous document is kept as a backup until the
new one is in place. An invalid stored document is rejected with HTTP 500 instead
of being silently discarded.

## M03 export format

`GET /api/python-benchmarks/:experimentId/export` returns:

```json
{
  "status": "success",
  "data": {
    "format": "zheta.python-benchmark",
    "version": 1,
    "experimentId": "growth-sorted-search",
    "problemId": "sorted-search",
    "sourceHash": "<sha256 of the submitted source>",
    "createdAt": "2026-01-01T00:00:00.000Z",
    "updatedAt": "2026-01-01T00:01:00.000Z",
    "config": {
      "functionName": "contains",
      "generator": { "kind": "shuffled-integers" },
      "seed": 42,
      "families": [
        { "id": "distinct", "kind": "distinct" },
        { "id": "repeated", "kind": "repeated" }
      ],
      "repetitions": 5,
      "warmupRepetitions": 1
    },
    "sizes": [1000, 2000, 4000, 8000],
    "limits": {
      "timeoutMs": 10000,
      "memoryLimitMb": 128,
      "maxProcesses": 16,
      "maxOutputBytes": 16384,
      "maxInputSize": 1000000,
      "maxTotalMs": 120000,
      "maxSamples": 400
    },
    "environment": {
      "platform": "linux",
      "arch": "x64",
      "osRelease": "6.8.0",
      "nodeVersion": "v24.0.0",
      "pythonVersion": "Python 3.14.5",
      "cpuCount": 8,
      "totalMemoryBytes": 17179869184,
      "measuredAt": "2026-01-01T00:00:00.000Z",
      "isolation": {
        "userCodeProcess": "isolated-python-process",
        "countInstrumentation": "disabled",
        "inputPreparationTimed": false,
        "inferenceExclusion": true
      }
    },
    "status": "completed",
    "units": { "duration": "nanoseconds", "preparation": "nanoseconds" },
    "samples": [
      {
        "familyId": "distinct",
        "familyKind": "distinct",
        "size": 1000,
        "repetition": 0,
        "durationNs": 12345,
        "preparationNs": 98765,
        "timeUnit": "nanoseconds",
        "inputHash": "8a1c..."
      }
    ],
    "aggregates": [
      {
        "familyId": "distinct",
        "familyKind": "distinct",
        "size": 1000,
        "sampleCount": 5,
        "medianNs": 12000,
        "meanNs": 12400,
        "minNs": 11000,
        "maxNs": 14000,
        "standardDeviationNs": 1000,
        "coefficientOfVariation": 0.0806,
        "distinctInputCount": 5,
        "timeUnit": "nanoseconds"
      }
    ],
    "truncations": [],
    "exportedAt": "2026-01-01T00:02:00.000Z"
  }
}
```

M03 should key series by `familyId` and `size`, use `aggregates[].medianNs` for
growth curves, and keep `samples[]` for dispersion or re-aggregation.
`truncations` records an interrupted attempt that produced no complete sample
set. If a later run measured the same family and size, use the samples for that
point; the truncation remains as history. Do not interpolate a size that has
neither samples nor an aggregate.

## Inference exclusion

AI inference must not run concurrently with a benchmark. The backend exposes one
exclusive lane in `services/inference/inferenceGate.ts`:

- `executePythonBenchmark` acquires the lane for the whole collection request.
- Any future LiteLLM/chat client must wrap its model call with
  `inferenceGate.runExclusive(...)`.
- The gate queues callers in order. If a caller waits longer than
  `BENCHMARK_INFERENCE_LOCK_TIMEOUT_MS`, the request fails with HTTP 503 instead
  of starting work alongside a benchmark.

The gate prevents benchmark/inference overlap inside this backend process. It
does not police external clients that call LiteLLM directly on port 4000, so keep
the gateway on a private network or add an equivalent queue at that boundary.

## Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `BENCHMARK_MAX_INPUT_SIZE` | `1000000` | Largest size accepted in one run. Larger sizes are truncated before execution. |
| `BENCHMARK_MAX_TOTAL_MS` | `120000` | Total wall-clock budget for one collection request. |
| `BENCHMARK_MAX_SAMPLES` | `400` | Maximum stored samples in one experiment document. |
| `BENCHMARK_INFERENCE_LOCK_TIMEOUT_MS` | `30000` | Maximum wait for the inference exclusion lane. |
| `BENCHMARK_DATA_DIR` | `.data/benchmarks` | JSON document directory; `/app/data/benchmarks` in Docker with a named volume. |

Python binary, per-case timeout, memory, process, output, and concurrency limits
come from the existing `PYTHON_RUNNER_*` variables.

## Tests

```bash
npm test --workspace @zheta/backend
```

The benchmark suite covers:

- median, variability, and distinct-input aggregation;
- M03 export shape and metadata;
- a mutating solution that succeeds only when every repetition receives a fresh
  equivalent input;
- repeated versus distinct input hashes;
- preparation and copy time reported outside `durationNs`;
- a real timeout that keeps earlier samples and records the truncation;
- size-limit interruption and configuration conflicts;
- the HTTP run/export endpoints and the inference exclusion gate.

Real-CPython tests are skipped automatically when the configured Python binary is
unavailable.

See [pythonRunner.md](pythonRunner.md#deployment-hardening) for the shared
isolation model and its limits.
