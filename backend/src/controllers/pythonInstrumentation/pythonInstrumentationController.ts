import type { RequestHandler } from "express";
import {
  success,
  type PythonInstrumentationRequest,
  type PythonInstrumentationResponse,
} from "@shared";

import { executePythonInstrumentation } from "../../services/pythonInstrumentation/service";
import { getValidatedBody } from "../../utils/validatedInput";

export const runPythonInstrumentation: RequestHandler<
  Record<string, string>,
  PythonInstrumentationResponse
> = async (req, res) => {
  const request = getValidatedBody<PythonInstrumentationRequest>(req);
  const data = await executePythonInstrumentation(request);

  res.status(200).json(success(data));
};
