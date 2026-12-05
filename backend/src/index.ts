import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { join, resolve } from "node:path";

import cors from "cors";
import express from "express";

import { env } from "./config/env";
import { errorHandler } from "./middleware/errorMiddleware";
import { notFoundHandler } from "./middleware/notFoundMiddleware";
import { requestLogger } from "./middleware/requestLoggerMiddleware";
import { apiRouter } from "./routes";
import { mcpRouter } from "./routes/mcpRoutes";

const app = express();
const frontendCandidates = [
  resolve(env.FRONTEND_DIR),
  resolve(process.cwd(), "frontend/dist"),
  resolve(process.cwd(), "../frontend/dist"),
  resolve(process.cwd(), "public"),
];
const frontendDir =
  frontendCandidates.find((candidate) => existsSync(join(candidate, "index.html"))) ??
  resolve(env.FRONTEND_DIR);
const hasFrontendBuild = existsSync(join(frontendDir, "index.html"));

app.disable("x-powered-by");

app.use(cors({ origin: env.corsOrigins }));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(requestLogger);

app.use("/api", apiRouter);
app.use("/mcp", mcpRouter);

if (hasFrontendBuild) {
  app.use(express.static(frontendDir, { index: false }));
  app.use((req, res, next) => {
    const isApiPath = req.path === "/api" || req.path.startsWith("/api/");
    const isMcpPath = req.path === "/mcp" || req.path.startsWith("/mcp/");

    if (req.method !== "GET" || isApiPath || isMcpPath) {
      next();
      return;
    }

    res.sendFile(join(frontendDir, "index.html"));
  });
}

app.use(notFoundHandler);
app.use(errorHandler);

const server = createServer(app);

server.listen(env.PORT, env.HOST, () => {
  console.log(`API listening on http://${env.HOST}:${env.PORT} (${env.NODE_ENV})`);
  console.log(`Health check: http://${env.HOST}:${env.PORT}/api/health`);
  console.log(`MCP endpoint: http://${env.HOST}:${env.PORT}/mcp`);

  if (hasFrontendBuild) {
    console.log(`Frontend served from ${frontendDir}`);
  }
});

const shutdown = (signal: NodeJS.Signals): void => {
  console.log(`\n${signal} received. Closing HTTP server...`);

  server.close((error) => {
    if (error) {
      console.error("Failed to close HTTP server:", error);
      process.exit(1);
    }

    process.exit(0);
  });
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
