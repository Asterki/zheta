import type { RequestHandler } from "express";
import {
  success,
  type PythonProfilingRequest,
  type PythonProfilingResponse,
} from "@shared";

import { executePythonProfiling } from "../../services/pythonProfiling/service";
import { getValidatedBody } from "../../utils/validatedInput";

export const runPythonProfiling: RequestHandler<
  Record<string, string>,
  PythonProfilingResponse
> = async (req, res) => {
  const request = getValidatedBody<PythonProfilingRequest>(req);
  const data = await executePythonProfiling(request);

  res.status(200).json(success(data));
};
