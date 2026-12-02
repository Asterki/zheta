import { Router } from "express";

import { healthRouter } from "./healthRoutes";
import { pythonRunnerRouter } from "./pythonRunnerRoutes";

export const apiRouter = Router();

apiRouter.use("/health", healthRouter);
apiRouter.use("/python-runs", pythonRunnerRouter);
