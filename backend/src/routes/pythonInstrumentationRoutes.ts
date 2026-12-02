import { Router } from "express";
import { pythonInstrumentationRequestSchema } from "@shared";

import { runPythonInstrumentation } from "../controllers/pythonInstrumentation/pythonInstrumentationController";
import { validateBody } from "../middleware/validateMiddleware";

export const pythonInstrumentationRouter = Router();

pythonInstrumentationRouter.post(
  "/",
  validateBody(pythonInstrumentationRequestSchema),
  runPythonInstrumentation,
);
