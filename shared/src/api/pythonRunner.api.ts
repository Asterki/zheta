import type { z } from "zod";

import { pythonRunDataSchema, pythonRunRequestSchema } from "../schemas/pythonRunner.schema";
import type { ApiResponse } from "./response";

export type PythonRunRequest = z.infer<typeof pythonRunRequestSchema>;

export type PythonRunResponseData = z.infer<typeof pythonRunDataSchema>;

export type PythonRunResponse = ApiResponse<PythonRunResponseData>;
