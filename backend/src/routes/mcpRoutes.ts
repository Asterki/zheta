import type { RequestHandler } from "express";
import { Router } from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

import { createMcpServer } from "../mcp/server";

const methodNotAllowed: RequestHandler = (_req, res) => {
  res.status(405).json({
    jsonrpc: "2.0",
    error: {
      code: -32000,
      message: "Method not allowed. Use POST for the stateless MCP endpoint.",
    },
    id: null,
  });
};

const handleMcpRequest: RequestHandler = async (req, res) => {
  const server = createMcpServer();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });

  res.on("close", () => {
    void transport.close();
    void server.close();
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    console.error("Failed to handle MCP request:", error);

    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: {
          code: -32603,
          message: "Internal server error",
        },
        id: null,
      });
    }
  }
};

export const mcpRouter = Router();

mcpRouter.post("/", handleMcpRequest);
mcpRouter.get("/", methodNotAllowed);
mcpRouter.delete("/", methodNotAllowed);
