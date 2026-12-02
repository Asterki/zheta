import { Router } from "express";

import { healthRouter } from "./healthRoutes";
import { pythonInstrumentationRouter } from "./pythonInstrumentationRoutes";
import { pythonRunnerRouter } from "./pythonRunnerRoutes";

export const apiRouter = Router();

apiRouter.use("/health", healthRouter);
apiRouter.use("/python-instrumentations", pythonInstrumentationRouter);
apiRouter.use("/python-runs", pythonRunnerRouter);
