import { Router } from "express";
import { pythonRunRequestSchema } from "@shared";

import { runPythonTests } from "../controllers/pythonRunner/pythonRunnerController";
import { validateBody } from "../middleware/validateMiddleware";

export const pythonRunnerRouter = Router();

pythonRunnerRouter.post("/", validateBody(pythonRunRequestSchema), runPythonTests);
