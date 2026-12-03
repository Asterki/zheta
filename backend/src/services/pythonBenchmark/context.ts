import { getPythonInfo, resolvePythonBinary } from "../pythonRunner/pythonInterpreter";
import { createBenchmarkEnvironment } from "./environment";
import type { BenchmarkRunContext } from "./types";

export const prepareBenchmarkContext = async (): Promise<BenchmarkRunContext> => {
  const pythonBinary = resolvePythonBinary();
  const python = await getPythonInfo(pythonBinary);

  return {
    pythonBinary: python.executable,
    environment: createBenchmarkEnvironment(`Python ${python.version}`, new Date()),
  };
};
