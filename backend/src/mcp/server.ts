import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  benchmarkExportParamsSchema,
  benchmarkRequestSchema,
  curveFitRequestSchema,
  mathAnalysisRequestSchema,
  pythonInstrumentationRequestSchema,
  pythonProfilingRequestSchema,
  pythonRunRequestSchema,
  validationSuiteRequestSchema,
} from "@shared";

import { fitEmpiricalCurves } from "../services/mathAnalysis/fitEmpiricalCurves";
import { runThreePillarDemo } from "../services/mathAnalysis/runThreePillarDemo";
import { analyzeCode } from "../services/mathAnalysis/analyzeCodeService";
import { runValidationSuite } from "../services/mathAnalysis/validationSuite";
import { executePythonBenchmark, exportPythonBenchmark } from "../services/pythonBenchmark/service";
import { executePythonInstrumentation } from "../services/pythonInstrumentation/service";
import { executePythonProfiling } from "../services/pythonProfiling/service";
import { executePythonTests } from "../services/pythonRunner/service";

const SERVER_NAME = "zheta";
const SERVER_VERSION = "1.0.0";

const textResult = (data: unknown) => ({
  content: [
    {
      type: "text" as const,
      text: typeof data === "string" ? data : JSON.stringify(data, null, 2),
    },
  ],
});

const errorResult = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);

  return {
    isError: true,
    content: [{ type: "text" as const, text: message }],
  };
};

const runTool = async <T>(work: () => Promise<T> | T) => {
  try {
    return textResult(await work());
  } catch (error) {
    return errorResult(error);
  }
};

/**
 * Stateless Streamable HTTP MCP server. A fresh instance is connected for every
 * request so the endpoint does not keep per-client state in memory.
 */
export const createMcpServer = (): McpServer => {
  const server = new McpServer(
    {
      name: SERVER_NAME,
      version: SERVER_VERSION,
    },
    {
      capabilities: {
        tools: {},
      },
    },
  );

  server.registerTool(
    "run_python_tests",
    {
      title: "Run Python tests",
      description:
        "Execute a Python function against test cases in an isolated child process and report pass/fail results.",
      inputSchema: pythonRunRequestSchema.shape,
    },
    async (request) => runTool(() => executePythonTests(request)),
  );

  server.registerTool(
    "instrument_python",
    {
      title: "Instrument Python",
      description:
        "Execute an instrumented copy of Python code and report line events and block iteration counts.",
      inputSchema: pythonInstrumentationRequestSchema.shape,
    },
    async (request) => runTool(() => executePythonInstrumentation(request)),
  );

  server.registerTool(
    "profile_python",
    {
      title: "Profile Python",
      description:
        "Run baseline, line profiling, and tracemalloc phases for Python code and return timing and memory metrics.",
      inputSchema: pythonProfilingRequestSchema.shape,
    },
    async (request) => runTool(() => executePythonProfiling(request)),
  );

  server.registerTool(
    "run_python_benchmark",
    {
      title: "Run Python growth benchmark",
      description:
        "Measure a Python function over increasing input sizes and persist an append-only benchmark document.",
      inputSchema: benchmarkRequestSchema.shape,
    },
    async (request) => runTool(() => executePythonBenchmark(request)),
  );

  server.registerTool(
    "export_python_benchmark",
    {
      title: "Export Python benchmark",
      description: "Return the stored benchmark document for an experiment id.",
      inputSchema: benchmarkExportParamsSchema.shape,
    },
    async ({ experimentId }) => runTool(() => exportPythonBenchmark(experimentId)),
  );

  server.registerTool(
    "analyze_math",
    {
      title: "Analyze math complexity",
      description:
        "Derive symbolic work expressions and complexity classes from Python source with the SymPy analyzer.",
      inputSchema: mathAnalysisRequestSchema.shape,
    },
    async (request) => runTool(() => analyzeCode(request)),
  );

  server.registerTool(
    "fit_math_curves",
    {
      title: "Fit empirical curves",
      description: "Fit empirical growth observations to candidate complexity curves.",
      inputSchema: curveFitRequestSchema.shape,
    },
    async (request) => runTool(() => fitEmpiricalCurves(request)),
  );

  server.registerTool(
    "validate_math_suite",
    {
      title: "Validate math suite",
      description:
        "Compare symbolic analysis, instrumentation counts, and benchmark data on the shared validation cases.",
      inputSchema: validationSuiteRequestSchema.shape,
    },
    async (request) => runTool(() => runValidationSuite(request)),
  );

  server.registerTool(
    "get_math_demo",
    {
      title: "Get math demo",
      description: "Run the three-pillar demo and return its report.",
    },
    async () => runTool(() => runThreePillarDemo()),
  );

  return server;
};
