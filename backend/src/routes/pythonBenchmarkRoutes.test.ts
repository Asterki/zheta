import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { rm } from "node:fs/promises";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import { after, before, describe, it } from "node:test";
import express from "express";
import {
  apiResponseSchema,
  benchmarkDataSchema,
  benchmarkExportSchema,
  errorDataSchema,
} from "@shared";

import { env } from "../config/env";

const pythonBinary =
  process.env.PYTHON_RUNNER_PYTHON_BIN?.trim() ||
  (process.platform === "win32" ? "python" : "python3");
const probe = spawnSync(pythonBinary, ["--version"], { encoding: "utf8", timeout: 5000 });
const isPythonAvailable = probe.status === 0;
const experimentId = `benchmark-route-${Date.now()}`;
const storedPath = resolve(env.BENCHMARK_DATA_DIR, `${experimentId}.json`);

describe("POST /api/python-benchmarks", () => {
  let server: Server;
  let baseUrl = "";

  before(async () => {
    const [{ pythonBenchmarkRouter }, { errorHandler }] = await Promise.all([
      import("./pythonBenchmarkRoutes"),
      import("../middleware/errorMiddleware"),
    ]);
    const app = express();

    app.use(express.json());
    app.use("/api/python-benchmarks", pythonBenchmarkRouter);
    app.use(errorHandler);

    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolveListening) => {
      server.once("listening", resolveListening);
    });

    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    await rm(storedPath, { force: true }).catch(() => undefined);
    await new Promise<void>((resolveClose, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }

        resolveClose();
      });
    });
  });

  it("rejects invalid payloads with the shared error envelope", async () => {
    const response = await fetch(`${baseUrl}/api/python-benchmarks`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: "def solve():\n    return 1\n" }),
    });

    assert.equal(response.status, 400);

    const parsed = apiResponseSchema(errorDataSchema).safeParse(await response.json());

    assert.equal(parsed.success, true);

    if (!parsed.success) {
      return;
    }

    assert.equal(parsed.data.status, "error");
    assert.equal(typeof parsed.data.data.message, "string");
  });

  it(
    "returns samples and an M03-compatible export in the shared envelope",
    { skip: isPythonAvailable ? false : `Python binary "${pythonBinary}" is not available` },
    async () => {
      const response = await fetch(`${baseUrl}/api/python-benchmarks`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          experimentId,
          problemId: "route-smoke",
          code: "def solve(values):\n    return len(values)\n",
          functionName: "solve",
          generator: { kind: "ascending-integers" },
          seed: 3,
          sizes: [10],
          families: [{ id: "repeated", kind: "repeated" }],
          repetitions: 2,
          warmupRepetitions: 0,
          limits: { timeoutMs: 10_000 },
        }),
      });

      assert.equal(response.status, 200);

      const parsed = apiResponseSchema(benchmarkDataSchema).safeParse(await response.json());

      assert.equal(parsed.success, true);

      if (!parsed.success) {
        return;
      }

      assert.equal(parsed.data.status, "success");
      assert.equal(parsed.data.data.status, "completed");
      assert.equal(parsed.data.data.samples.length, 2);
      assert.equal(parsed.data.data.environment.isolation.countInstrumentation, "disabled");

      const exportResponse = await fetch(
        `${baseUrl}/api/python-benchmarks/${experimentId}/export`,
      );

      assert.equal(exportResponse.status, 200);

      const exported = apiResponseSchema(benchmarkExportSchema).safeParse(
        await exportResponse.json(),
      );

      assert.equal(exported.success, true);

      if (!exported.success) {
        return;
      }

      assert.equal(exported.data.status, "success");
      assert.equal(exported.data.data.format, "zheta.python-benchmark");
      assert.equal(exported.data.data.exportedAt.length > 0, true);
      assert.equal(exported.data.data.samples.length, 2);
    },
  );

  it("returns not_found for an unknown experiment export", async () => {
    const response = await fetch(
      `${baseUrl}/api/python-benchmarks/missing-experiment/export`,
    );

    assert.equal(response.status, 404);

    const parsed = apiResponseSchema(errorDataSchema).safeParse(await response.json());

    assert.equal(parsed.success, true);

    if (!parsed.success) {
      return;
    }

    assert.equal(parsed.data.status, "error");
  });
});
