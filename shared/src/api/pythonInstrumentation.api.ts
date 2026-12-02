import type { z } from "zod";

import {
  pythonInstrumentationDataSchema,
  pythonInstrumentationRequestSchema,
} from "../schemas/pythonInstrumentation.schema";
import type { ApiResponse } from "./response";

export type PythonInstrumentationRequest = z.infer<typeof pythonInstrumentationRequestSchema>;

export type PythonInstrumentationResponseData = z.infer<typeof pythonInstrumentationDataSchema>;

export type PythonInstrumentationResponse = ApiResponse<PythonInstrumentationResponseData>;
