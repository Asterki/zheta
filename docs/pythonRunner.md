# Python runner

The backend can execute real Python functions through an isolated CPython child
process per test case. User code never runs inside the Node.js API process.

For block-level observability on an instrumented temporary copy, see
[pythonInstrumentation.md](pythonInstrumentation.md). For line/block timing and
traced memory in separate child-process runs, see
[pythonProfiling.md](pythonProfiling.md).

> **Security warning:** this runner is defense-in-depth, **not a security
> boundary**. It is not safe to expose to untrusted public traffic without
> additional infrastructure hardening (see [Deployment hardening](#deployment-hardening)).
> No isolation guarantee is promised for public deployments.

## Endpoint

```http
POST /api/python-runs
Content-Type: application/json
```

```json
{
  "code": "def add(a, b):\n    return a + b\n",
  "functionName": "add",
  "tests": [
    { "name": "small numbers", "args": [2, 3], "expectedOutput": 5 },
    { "name": "negatives", "args": [-1, 1], "expectedOutput": 0 }
  ],
  "limits": { "timeoutMs": 2000, "memoryLimitMb": 128 }
}
```

`args` are passed positionally to `functionName`. The endpoint returns HTTP
`200` with the shared response envelope even when tests fail. Failing tests are
data, not HTTP errors.

```json
{
  "status": "success",
  "data": {
    "mode": "real",
    "pythonVersion": "Python 3.14.5",
    "limits": {
      "timeoutMs": 2000,
      "memoryLimitMb": 128,
      "maxProcesses": 16,
      "maxOutputBytes": 16384
    },
    "results": [
      {
        "index": 0,
        "name": "small numbers",
        "status": "passed",
        "expectedOutput": 5,
        "actualOutput": 5,
        "stdout": "",
        "stderr": "",
        "durationMs": 12.4
      }
    ],
    "summary": {
      "total": 1,
      "passed": 1,
      "failed": 0,
      "exceptions": 0,
      "timeouts": 0,
      "durationMs": 45.2
    }
  }
}
```

### Status classification

| Status | Meaning |
| --- | --- |
| `passed` | The function ran and its JSON result deep-equals `expectedOutput`. |
| `failed` | The function ran correctly but returned a different JSON value. |
| `exception` | Syntax/import/runtime error, non-serializable return value, output/result limit exceeded, or runner protocol error. |
| `timeout` | The per-case timeout or the global run budget was exceeded. |

Comparison happens in the Node.js API process with `isDeepStrictEqual` on the
parsed JSON values: object key order is ignored, while booleans and numbers are
distinct. A Python `tuple` serializes as a JSON array. Sets, custom objects, and
other non-JSON values are reported as `exception`
(`TypeError`/`ValueError`/`SerializationError`), not `failed`. Expected outputs
are never sent to the CPython child process; it only receives the arguments.

## Limits

| Limit | Default | Maximum | Notes |
| --- | --- | --- | --- |
| `timeoutMs` | 3000 | 10000 | Per test case. The process tree is killed with `SIGKILL`/`taskkill /T /F`. |
| `memoryLimitMb` | 128 | 512 | `RLIMIT_AS` on POSIX. Best-effort on Windows. |
| `maxProcesses` | 16 | `PYTHON_RUNNER_MAX_PROCESSES` (16) | `RLIMIT_NPROC` on POSIX. Process creation is also blocked by the audit hook. |
| `maxOutputBytes` | 16384 | 65536 | Per stream (`stdout` and `stderr`). The process is killed when exceeded. |

Additional server-side limits:

- 1 to 50 test cases per request.
- 100,000 characters of submitted code.
- A 1 MiB cap on the serialized per-case result (`ResultTooLarge`).
- A global run budget (`PYTHON_RUNNER_MAX_TOTAL_MS`, default 30s). Tests that
  cannot start before the deadline are reported as `timeout`.
- A concurrency limit (`PYTHON_RUNNER_MAX_CONCURRENCY`, default 2) with a queue
  timeout that returns HTTP `503` when the runner is saturated.

## Isolation model

For every test case the runner:

1. Creates a fresh temporary workspace with `mkdtemp`.
2. Writes `solution.py`, the harness, and a JSON payload there.
3. Spawns Python with `-I -S -B -u -X utf8`, an isolated working directory, and
   an allowlisted environment. API secrets and site-packages are not inherited.
4. Installs a Python audit hook **before** importing user code. The hook:
   - blocks network operations (`socket.*`),
   - blocks process creation (`os.system`, `os.exec*`, `subprocess.Popen`, ...),
   - blocks native library loading (`ctypes.*`),
   - blocks reads outside the runner workspace and the Python standard library,
   - blocks writes outside the workspace,
   - blocks dangerous imports (`socket`, `subprocess`, `ctypes`, `multiprocessing`, ...).
5. Applies POSIX resource limits (`RLIMIT_AS`, `RLIMIT_CPU`, `RLIMIT_NPROC`,
   `RLIMIT_FSIZE`, `RLIMIT_NOFILE`).
6. Captures `stdout`/`stderr` with a hard byte cap.
7. Kills the full process tree on timeout or output overflow.
8. Deletes the workspace in a `finally` block.

The Docker socket is never mounted or exposed. The child process receives only
`PATH`, `SYSTEMROOT`/`WINDIR` (Windows), and temporary-directory variables.

### What is not guaranteed

- A Python audit hook is **not** a kernel sandbox. A determined attacker may
  find bypasses (for example through a native extension not covered by the
  import deny-list).
- Windows has no `resource.setrlimit`; memory and process limits rely on the
  timeout, process-tree kill, and audit hook.
- File-system restrictions are enforced at the Python level, not with mount
  namespaces.
- Network isolation is enforced at the Python level, not with a network
  namespace.
- The API process and the Python child share the host kernel and, in the Docker
  image, the container file system.

## Mock mode

Set `PYTHON_RUNNER_MODE=mock` to iterate without CPython. The response includes
`"mode": "mock"` and never executes code. Deterministic directives in the
submitted code select the simulated outcome:

```python
# zheta:mock=pass
# zheta:mock=fail
# zheta:mock=exception
# zheta:mock=timeout
```

Without a directive every case passes.

## Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `PYTHON_RUNNER_MODE` | `real` | `real` or `mock`. |
| `PYTHON_RUNNER_PYTHON_BIN` | `python` (Windows) / `python3` | Python launcher used for discovery. The runner resolves `sys.executable` and spawns that real binary. |
| `PYTHON_RUNNER_DEFAULT_TIMEOUT_MS` | `3000` | Default per-case timeout. |
| `PYTHON_RUNNER_MAX_TIMEOUT_MS` | `10000` | Maximum accepted per-case timeout. |
| `PYTHON_RUNNER_DEFAULT_MEMORY_MB` | `128` | Default memory limit. |
| `PYTHON_RUNNER_MAX_MEMORY_MB` | `512` | Maximum accepted memory limit. |
| `PYTHON_RUNNER_MAX_PROCESSES` | `16` | Default and server-side cap for the process limit. |
| `PYTHON_RUNNER_DEFAULT_MAX_OUTPUT_BYTES` | `16384` | Default per-stream output cap. |
| `PYTHON_RUNNER_MAX_CONCURRENCY` | `2` | Concurrent runs inside the API process. |
| `PYTHON_RUNNER_QUEUE_TIMEOUT_MS` | `10000` | Wait time before returning `503`. |
| `PYTHON_RUNNER_MAX_TOTAL_MS` | `30000` | Global budget for one request. |

The backend Docker image installs `python3` so `real` mode works in the local
Compose stack. For production, prefer a **separate runner service/container**
with its own CPU/memory/PID cgroups, no network, a read-only root filesystem,
and a restrictive seccomp/AppArmor profile.

## Deployment hardening

At minimum, before exposing this endpoint to untrusted users:

- Run the runner in its own container, not inside the API container.
- Drop all Linux capabilities and run as a non-root user.
- Apply cgroups v2 limits for memory, CPU, and PIDs.
- Disable networking for the runner container (or enforce egress policy).
- Mount a read-only root filesystem with a small writable `tmpfs`.
- Use seccomp/AppArmor (or a dedicated sandbox such as nsjail, firejail, or
  gVisor) to restrict syscalls.
- Keep secrets out of the runner environment and volume mounts.
- Never mount the Docker socket.
- Add request authentication, rate limiting, and audit logging.

## Tests

```bash
npm test --workspace @zheta/backend
```

The suite covers a correct solution, an incorrect result, a Python exception,
a syntax error, an infinite loop timeout, an output flood, mock mode, and the
HTTP route. Real-CPython tests are skipped automatically when the configured
Python binary is unavailable.
