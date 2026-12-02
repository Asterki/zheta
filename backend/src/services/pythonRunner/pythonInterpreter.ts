import { execFile } from "node:child_process";
import { z } from "zod";

import { env } from "../../config/env";
import { HttpError } from "../../utils/httpError";

const pythonInfoSchema = z.object({
  executable: z.string().min(1),
  version: z.string().min(1),
});

export type PythonInfo = z.infer<typeof pythonInfoSchema>;

const DISCOVERY_SCRIPT =
  'import json, sys; print(json.dumps({"executable": sys.executable, "version": sys.version.split()[0]}))';

const pythonInfoCache = new Map<string, Promise<PythonInfo>>();

export const resolvePythonBinary = (): string => {
  const configured = env.PYTHON_RUNNER_PYTHON_BIN?.trim();

  if (configured) {
    return configured;
  }

  return process.platform === "win32" ? "python" : "python3";
};

const discoverPython = (binary: string): Promise<PythonInfo> =>
  new Promise<PythonInfo>((resolve, reject) => {
    execFile(
      binary,
      ["-I", "-S", "-c", DISCOVERY_SCRIPT],
      { timeout: 10_000, windowsHide: true },
      (error, stdout) => {
        if (error) {
          reject(
            new HttpError(
              503,
              `Python runner is unavailable: could not start "${binary}"`,
              error.message,
            ),
          );
          return;
        }

        let parsedJson: unknown;

        try {
          parsedJson = JSON.parse(stdout.trim());
        } catch {
          reject(
            new HttpError(
              503,
              `Python runner is unavailable: "${binary}" returned an unexpected response`,
            ),
          );
          return;
        }

        const parsed = pythonInfoSchema.safeParse(parsedJson);

        if (!parsed.success) {
          reject(
            new HttpError(
              503,
              `Python runner is unavailable: "${binary}" returned an unexpected response`,
            ),
          );
          return;
        }

        resolve(parsed.data);
      },
    );
  });

export const getPythonInfo = (binary: string): Promise<PythonInfo> => {
  const cached = pythonInfoCache.get(binary);

  if (cached) {
    return cached;
  }

  const pending = discoverPython(binary).catch((error: unknown) => {
    pythonInfoCache.delete(binary);
    throw error;
  });

  pythonInfoCache.set(binary, pending);
  return pending;
};
