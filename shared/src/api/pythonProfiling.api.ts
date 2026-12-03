import type { z } from "zod";

import {
  pythonProfilingDataSchema,
  pythonProfilingRequestSchema,
} from "../schemas/pythonProfiling.schema";
import type { ApiResponse } from "./response";

export type PythonProfilingRequest = z.infer<typeof pythonProfilingRequestSchema>;

export type PythonProfilingResponseData = z.infer<typeof pythonProfilingDataSchema>;

export type PythonProfilingResponse = ApiResponse<PythonProfilingResponseData>;
