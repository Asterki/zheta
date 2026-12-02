import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import type { PythonRunLimits, PythonRunRequest, PythonTestCase } from "@shared";

import { createRealRunner } from "./realRunner";

const pythonBinary =
  process.env.PYTHON_RUNNER_PYTHON_BIN?.trim() ||
  (process.platform === "win32" ? "python" : "python3");
const probe = spawnSync(pythonBinary, ["--version"], { encoding: "utf8", timeout: 5000 });
const isPythonAvailable = probe.status === 0;

const runner = createRealRunner();

const run = (
  code: string,
  functionName: string,
  tests: PythonTestCase[],
  limits?: PythonRunLimits,
): Promise<Awaited<ReturnType<typeof runner>>> =>
  runner({
    code,
    functionName,
    tests,
    ...(limits ? { limits } : {}),
  } satisfies PythonRunRequest);

describe(
  "real python runner",
  { skip: isPythonAvailable ? false : `Python binary "${pythonBinary}" is not available` },
  () => {
    it("passes a correct solution and captures stdout", { timeout: 15_000 }, async () => {
      const data = await run(
        'def sum_values(values):\n    print("running")\n    return sum(values)\n',
        "sum_values",
        [{ name: "sums a list", args: [[1, 2, 3]], expectedOutput: 6 }],
      );

      assert.equal(data.mode, "real");
      assert.ok(data.pythonVersion?.startsWith("Python"));
      assert.equal(data.summary.passed, 1);
      assert.equal(data.summary.total, 1);
      assert.equal(data.results[0]?.status, "passed");
      assert.equal(data.results[0]?.actualOutput, 6);
      assert.match(data.results[0]?.stdout ?? "", /running/);
    });

    it("reports an incorrect result as failed", { timeout: 15_000 }, async () => {
      const data = await run(
        "def subtract(a, b):\n    return a - b\n",
        "subtract",
        [{ args: [2, 3], expectedOutput: 5 }],
      );

      assert.equal(data.summary.failed, 1);
      assert.equal(data.results[0]?.status, "failed");
      assert.equal(data.results[0]?.actualOutput, -1);
    });

    it("reports a runtime exception", { timeout: 15_000 }, async () => {
      const data = await run(
        'def explode():\n    raise ValueError("boom")\n',
        "explode",
        [{ args: [], expectedOutput: null }],
      );

      assert.equal(data.summary.exceptions, 1);
      assert.equal(data.results[0]?.status, "exception");
      assert.equal(data.results[0]?.error?.type, "ValueError");
      assert.match(data.results[0]?.error?.traceback ?? "", /ValueError/);
    });

    it("reports a syntax error as an exception", { timeout: 15_000 }, async () => {
      const data = await run(
        "def broken(:\n    return 1\n",
        "broken",
        [{ args: [], expectedOutput: 1 }],
      );

      assert.equal(data.results[0]?.status, "exception");
      assert.equal(data.results[0]?.error?.type, "SyntaxError");
    });

    it("kills an infinite loop and reports a timeout", { timeout: 15_000 }, async () => {
      const data = await run(
        "def spin():\n    while True:\n        pass\n",
        "spin",
        [{ args: [], expectedOutput: null }],
        { timeoutMs: 300 },
      );

      assert.equal(data.summary.timeouts, 1);
      assert.equal(data.results[0]?.status, "timeout");
      assert.equal(data.results[0]?.error?.type, "TimeoutError");
      assert.ok((data.results[0]?.durationMs ?? 0) < 10_000);
    });

    it("blocks network access from submitted code", { timeout: 15_000 }, async () => {
      const data = await run(
        "def connect():\n    import socket\n    return socket.gethostname()\n",
        "connect",
        [{ args: [], expectedOutput: null }],
      );

      assert.equal(data.results[0]?.status, "exception");
      assert.equal(data.results[0]?.error?.type, "ImportError");
    });

    it("blocks reads outside the workspace", { timeout: 15_000 }, async () => {
      const data = await run(
        'def read_secret():\n    import os\n    with open(os.path.expanduser("~/.zheta-secret"), "r") as handle:\n        return handle.read()\n',
        "read_secret",
        [{ args: [], expectedOutput: null }],
      );

      assert.equal(data.results[0]?.status, "exception");
      assert.equal(data.results[0]?.error?.type, "PermissionError");
    });

    it("stops runaway stdout and reports the output limit", { timeout: 15_000 }, async () => {
      const data = await run(
        'def flood():\n    while True:\n        print("x" * 4096)\n',
        "flood",
        [{ args: [], expectedOutput: null }],
        { timeoutMs: 2000, maxOutputBytes: 1024 },
      );

      assert.equal(data.results[0]?.status, "exception");
      assert.equal(data.results[0]?.error?.type, "OutputLimitExceeded");
    });
  },
);
