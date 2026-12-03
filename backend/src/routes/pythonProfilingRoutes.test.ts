import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import express from "express";
import {
  apiResponseSchema,
  errorDataSchema,
  pythonProfilingDataSchema,
} from "@shared";

const pythonBinary =
  process.env.PYTHON_RUNNER_PYTHON_BIN?.trim() ||
  (process.platform === "win32" ? "python" : "python3");
const probe = spawnSync(pythonBinary, ["--version"], { encoding: "utf8", timeout: 5000 });
const isPythonAvailable = probe.status === 0;

describe("POST /api/python-profilings", () => {
  let server: Server;
  let baseUrl = "";

  before(async () => {
    const [{ pythonProfilingRouter }, { errorHandler }] = await Promise.all([
      import("./pythonProfilingRoutes"),
      import("../middleware/errorMiddleware"),
    ]);
    const app = express();

    app.use(express.json());
    app.use("/api/python-profilings", pythonProfilingRouter);
    app.use(errorHandler);

    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => {
      server.once("listening", resolve);
    });

    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      });
    });
  });

  it("rejects invalid payloads with the shared error envelope", async () => {
    const response = await fetch(`${baseUrl}/api/python-profilings`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: "def add(a, b):\n    return a + b\n" }),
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
    "returns line, block, and traced-memory data in the shared response envelope",
    { skip: isPythonAvailable ? false : `Python binary "${pythonBinary}" is not available` },
    async () => {
      const response = await fetch(`${baseUrl}/api/python-profilings`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          code: "def add(a, b):\n    return a + b\n",
          functionName: "add",
          tests: [{ args: [2, 3], expectedOutput: 5 }],
        }),
      });

      assert.equal(response.status, 200);

      const parsed = apiResponseSchema(pythonProfilingDataSchema).safeParse(
        await response.json(),
      );

      assert.equal(parsed.success, true);

      if (!parsed.success) {
        return;
      }

      assert.equal(parsed.data.status, "success");
      assert.equal(parsed.data.data.results[0]?.status, "passed");
      assert.equal(parsed.data.data.cases[0]?.profiling.status, "measured");
      assert.equal(parsed.data.data.cases[0]?.memory.status, "measured");
      assert.ok(parsed.data.data.cases[0]?.profiling.lineMetrics.length);
      assert.ok(parsed.data.data.blockMap);
    },
  );
});
