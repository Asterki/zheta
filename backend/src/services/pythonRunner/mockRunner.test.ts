import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PythonRunRequest } from "@shared";

import { createMockRunner } from "./mockRunner";

const runner = createMockRunner();

const buildRequest = (code: string): PythonRunRequest => ({
  code,
  functionName: "solve",
  tests: [
    { name: "first", args: [1, 2], expectedOutput: 3 },
    { name: "second", args: [2, 2], expectedOutput: 4 },
  ],
});

describe("mock python runner", () => {
  it("passes every case by default", async () => {
    const data = await runner(buildRequest("def solve(a, b):\n    return a + b\n"));

    assert.equal(data.mode, "mock");
    assert.equal(data.summary.total, 2);
    assert.equal(data.summary.passed, 2);
    assert.equal(data.results[0]?.actualOutput, 3);
  });

  it("reports failed cases", async () => {
    const data = await runner(buildRequest("# zheta:mock=fail\ndef solve(a, b):\n    return 0\n"));

    assert.equal(data.summary.failed, 2);
    assert.equal(data.results[0]?.status, "failed");
    assert.notDeepEqual(data.results[0]?.actualOutput, data.results[0]?.expectedOutput);
  });

  it("reports exceptions", async () => {
    const data = await runner(
      buildRequest("# zheta:mock=exception\ndef solve(a, b):\n    return a + b\n"),
    );

    assert.equal(data.summary.exceptions, 2);
    assert.equal(data.results[0]?.error?.type, "MockException");
  });

  it("reports timeouts and applies the effective limit", async () => {
    const data = await runner({
      ...buildRequest("# zheta:mock=timeout\ndef solve(a, b):\n    return a + b\n"),
      limits: { timeoutMs: 250 },
    });

    assert.equal(data.summary.timeouts, 2);
    assert.equal(data.results[0]?.status, "timeout");
    assert.equal(data.limits.timeoutMs, 250);
  });
});
