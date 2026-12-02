import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import express from "express";
import { apiResponseSchema, errorDataSchema, pythonRunDataSchema } from "@shared";

process.env.PYTHON_RUNNER_MODE = "mock";

describe("POST /api/python-runs", () => {
  let server: Server;
  let baseUrl = "";

  before(async () => {
    const [{ pythonRunnerRouter }, { errorHandler }] = await Promise.all([
      import("./pythonRunnerRoutes"),
      import("../middleware/errorMiddleware"),
    ]);
    const app = express();

    app.use(express.json());
    app.use("/api/python-runs", pythonRunnerRouter);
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

  it("returns the runner result in the shared response envelope", async () => {
    const response = await fetch(`${baseUrl}/api/python-runs`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        code: "def add(a, b):\n    return a + b\n# zheta:mock=pass\n",
        functionName: "add",
        tests: [{ args: [2, 3], expectedOutput: 5 }],
      }),
    });

    assert.equal(response.status, 200);

    const parsed = apiResponseSchema(pythonRunDataSchema).safeParse(await response.json());

    assert.equal(parsed.success, true);

    if (!parsed.success) {
      return;
    }

    assert.equal(parsed.data.status, "success");
    assert.equal(parsed.data.data.mode, "mock");
    assert.equal(parsed.data.data.summary.passed, 1);
  });

  it("rejects invalid payloads with the shared error envelope", async () => {
    const response = await fetch(`${baseUrl}/api/python-runs`, {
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
});
