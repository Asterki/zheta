import type { PythonRunData, PythonRunRequest } from "@shared";

import { env } from "../../config/env";
import { createMockRunner } from "./mockRunner";
import { createRealRunner } from "./realRunner";
import type { PythonRunner } from "./types";

export type { PythonRunner } from "./types";

const defaultRunner: PythonRunner =
  env.PYTHON_RUNNER_MODE === "mock" ? createMockRunner() : createRealRunner();

export const executePythonTests = (
  request: PythonRunRequest,
  runner: PythonRunner = defaultRunner,
): Promise<PythonRunData> => runner(request);
