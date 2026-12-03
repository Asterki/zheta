import { Router } from "express";
import { pythonProfilingRequestSchema } from "@shared";

import { runPythonProfiling } from "../controllers/pythonProfiling/pythonProfilingController";
import { validateBody } from "../middleware/validateMiddleware";

export const pythonProfilingRouter = Router();

pythonProfilingRouter.post("/", validateBody(pythonProfilingRequestSchema), runPythonProfiling);
