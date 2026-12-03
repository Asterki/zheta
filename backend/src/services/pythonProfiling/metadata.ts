import type {
  PythonProfilingMemoryScope,
  PythonProfilingRuns,
  PythonProfilingTools,
  PythonProfilingUnits,
} from "@shared";

export const PYTHON_PROFILING_RUNS: PythonProfilingRuns = {
  baseline: {
    isolatedProcess: true,
    tracing: false,
    description:
      "Unmodified function call with no tracing; the reference timing for the separate profiling run.",
  },
  profiling: {
    isolatedProcess: true,
    tracing: true,
    description:
      "Separate CPython process with sys.settrace enabled; its duration is not combined with the baseline.",
  },
  memory: {
    isolatedProcess: true,
    tracing: false,
    description:
      "Separate CPython process with tracemalloc enabled; peak traced allocations are not process RSS.",
  },
};

export const PYTHON_PROFILING_TOOLS: PythonProfilingTools = {
  baseline: {
    name: "time.perf_counter_ns",
    unit: "nanoseconds",
    description:
      "Uninstrumented wall time around the function call, measured in a dedicated CPython child process.",
  },
  profiling: {
    name: "sys.settrace",
    unit: "nanoseconds",
    description:
      "Line events from the original source file; time between events is attributed to the active line as exclusive self time.",
  },
  memory: {
    name: "tracemalloc",
    unit: "bytes",
    description:
      "Peak memory for Python allocations tracked by tracemalloc during the function call, after module import.",
  },
};

export const PYTHON_PROFILING_UNITS: PythonProfilingUnits = {
  lineHits: "count",
  lineTime: "nanoseconds",
  blockLineHits: "count",
  blockTime: "nanoseconds",
  tracedMemory: "bytes",
};

export const PYTHON_PROFILING_MEMORY_SCOPE: PythonProfilingMemoryScope = {
  tool: "tracemalloc",
  unit: "bytes",
  isProcessTotal: false,
  description:
    "Peak traced Python allocations for the profiled call. This is not the total memory of the process, the container, or the host.",
  includes: [
    "Python objects allocated through CPython's traced allocator during the function call",
    "Peak and current bytes observed after module import and before result serialization",
  ],
  excludes: [
    "Interpreter startup, module import, and code-object allocations",
    "Memory allocated by C extensions outside tracemalloc's tracking",
    "Resident set size (RSS), container memory limits, and host memory",
  ],
};

export const PYTHON_PROFILING_LIMITATIONS = [
  "sys.settrace adds substantial overhead; attributed times are diagnostic and must not be used as benchmark baselines.",
  "Line self time is exclusive: callee time is attributed to callee lines, so line values do not overlap and can be summed.",
  "Block inclusive values overlap between ancestors and must never be summed; run totals use direct values only.",
  "Compound-statement headers belong to the parent block; a line shared by a header and a single-line suite maps to the deepest block range.",
  "tracemalloc peak is not RSS or the process/container/host total; it excludes allocations outside Python's traced allocator.",
  "Baseline, profiling, and memory are independent child-process runs; their durations are reported separately and must not be added.",
  "Each phase re-imports the submitted module, so top-level code executes once per phase and per test case.",
  "Only synchronous Python code in the submitted source is traced; C extensions, threads, and child processes are outside the profile.",
];
