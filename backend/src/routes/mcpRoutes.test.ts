import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import express from "express";

process.env.PYTHON_RUNNER_MODE = "mock";

const PROTOCOL_VERSION = "2025-06-18";

type JsonRpcResponse = {
  result?: Record<string, unknown>;
  error?: { code: number; message: string };
};

const parseEventStream = (body: string): JsonRpcResponse => {
  const dataLine = body
    .split("\n")
    .find((line) => line.startsWith("data: "));

  assert.ok(dataLine, "Expected an SSE data line");

  return JSON.parse(dataLine.slice("data: ".length)) as JsonRpcResponse;
};

describe("POST /mcp", () => {
  let server: Server;
  let baseUrl = "";

  before(async () => {
    const [{ mcpRouter }] = await Promise.all([import("./mcpRoutes")]);
    const app = express();

    app.use(express.json());
    app.use("/mcp", mcpRouter);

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

  const post = (payload: unknown): Promise<Response> =>
    fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": PROTOCOL_VERSION,
      },
      body: JSON.stringify(payload),
    });

  it("initializes and lists the registered tools", async () => {
    const initResponse = await post({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: "test", version: "1.0.0" },
      },
    });

    assert.equal(initResponse.status, 200);
    assert.match(initResponse.headers.get("content-type") ?? "", /text\/event-stream/);

    const initBody = parseEventStream(await initResponse.text());
    const serverInfo = initBody.result?.serverInfo as { name?: string } | undefined;

    assert.equal(serverInfo?.name, "zheta");

    const listResponse = await post({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
      params: {},
    });
    const listBody = parseEventStream(await listResponse.text());
    const tools = listBody.result?.tools as { name: string }[] | undefined;
    const names = tools?.map((tool) => tool.name) ?? [];

    assert.ok(names.includes("run_python_tests"));
    assert.ok(names.includes("analyze_math"));
    assert.ok(names.includes("get_math_demo"));
  });

  it("runs a tool through the same service contract as the REST API", async () => {
    const response = await post({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "run_python_tests",
        arguments: {
          code: "def add(a, b):\n    return a + b\n# zheta:mock=pass\n",
          functionName: "add",
          tests: [{ args: [2, 3], expectedOutput: 5 }],
        },
      },
    });

    assert.equal(response.status, 200);

    const body = parseEventStream(await response.text());
    const content = body.result?.content as { type: string; text: string }[] | undefined;
    const text = content?.[0]?.text;

    assert.ok(text);

    const data = JSON.parse(text) as { mode: string; summary: { passed: number } };

    assert.equal(data.mode, "mock");
    assert.equal(data.summary.passed, 1);
  });

  it("rejects GET because the endpoint is stateless", async () => {
    const response = await fetch(`${baseUrl}/mcp`);

    assert.equal(response.status, 405);
  });
});
