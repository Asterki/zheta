import type { RequestHandler } from "express";
import { success, type PythonRunRequest, type PythonRunResponse } from "@shared";

import { executePythonTests } from "../../services/pythonRunner/service";
import { getValidatedBody } from "../../utils/validatedInput";

export const runPythonTests: RequestHandler<Record<string, string>, PythonRunResponse> = async (
  req,
  res,
) => {
  const request = getValidatedBody<PythonRunRequest>(req);
  const data = await executePythonTests(request);

  res.status(200).json(success(data));
};
