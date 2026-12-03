import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  mathAnalysisResultSchema,
  type MathAnalysisRequest,
  type MathAnalysisResult,
} from "@shared";

import { env } from "../../config/env";
import { HttpError } from "../../utils/httpError";

const MAX_OUTPUT_BYTES = 4_194_304;
const SCRIPT_NAME = "math_analyzer.py";

let cachedBinary: string | undefined;

const binaryCandidates = (): string[] => {
  const configured = env.PYTHON_RUNNER_PYTHON_BIN?.trim();

  if (configured) {
    return [configured];
  }

  return process.platform === "win32"
    ? ["python3", "python", "py"]
    : ["python3", "python"];
};

export const resolveMathAnalyzerBinary = (): string => {
  if (cachedBinary) {
    return cachedBinary;
  }

  const candidates = binaryCandidates();
  const available = candidates.find((candidate) => {
    const probe = spawnSync(candidate, ["--version"], {
      encoding: "utf8",
      timeout: 5_000,
      windowsHide: true,
    });

    return probe.status === 0;
  });

  cachedBinary = available ?? candidates[0] ?? "python3";
  return cachedBinary;
};

export const resolveMathAnalyzerScript = (): string => {
  const candidates = [
    fileURLToPath(new URL("../../../python/math_analyzer.py", import.meta.url)),
    join(process.cwd(), "backend", "python", SCRIPT_NAME),
    join(process.cwd(), "python", SCRIPT_NAME),
  ];
  const found = candidates.find((candidate) => existsSync(candidate));

  if (!found) {
    throw new HttpError(
      503,
      "Math analyzer is unavailable: the Python analyzer script was not found",
      candidates,
    );
  }

  return found;
};

type ProcessResult = {
  stdout: string;
  stderr: string;
  exitCode: number | null;
};

const runAnalyzerProcess = (binary: string, script: string, input: string): Promise<ProcessResult> =>
  new Promise<ProcessResult>((resolve, reject) => {
    const child = spawn(binary, ["-I", "-B", "-X", "utf8", script], {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let outputBytes = 0;
    let settled = false;
    let timedOut = false;

    const finish = (exitCode: number | null): void => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timeoutTimer);

      if (outputBytes > MAX_OUTPUT_BYTES) {
        reject(new HttpError(502, "Math analyzer output exceeded the size limit"));
        return;
      }

      resolve({
        stdout: Buffer.concat(stdoutChunks).toString("utf8"),
        stderr: Buffer.concat(stderrChunks).toString("utf8"),
        exitCode,
      });
    };

    const collect = (chunks: Buffer[]) => (chunk: Buffer): void => {
      outputBytes += chunk.length;

      if (outputBytes > MAX_OUTPUT_BYTES) {
        child.kill();
        return;
      }

      chunks.push(chunk);
    };

    child.stdout.on("data", collect(stdoutChunks));
    child.stderr.on("data", collect(stderrChunks));
    child.once("error", (error: Error) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timeoutTimer);
      reject(
        new HttpError(503, `Math analyzer is unavailable: could not start "${binary}"`, error.message),
      );
    });
    child.once("close", (code: number | null) => {
      if (timedOut) {
        reject(
          new HttpError(
            504,
            `Math analyzer exceeded the ${env.MATH_ANALYZER_TIMEOUT_MS}ms time limit`,
          ),
        );
        return;
      }

      finish(code);
    });

    const timeoutTimer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, env.MATH_ANALYZER_TIMEOUT_MS);

    child.stdin.end(input, "utf8");
  });

const parseAnalyzerError = (payload: unknown): string | null => {
  if (typeof payload !== "object" || payload === null || !("error" in payload)) {
    return null;
  }

  const error = payload.error;
  return typeof error === "string" ? error : null;
};

export const analyzeCode = async (request: MathAnalysisRequest): Promise<MathAnalysisResult> => {
  const binary = resolveMathAnalyzerBinary();
  const script = resolveMathAnalyzerScript();
  const result = await runAnalyzerProcess(binary, script, JSON.stringify(request));

  let parsedJson: unknown;

  try {
    parsedJson = JSON.parse(result.stdout.trim());
  } catch {
    throw new HttpError(
      502,
      "Math analyzer returned an unexpected response",
      result.stderr.trim() || result.stdout.slice(0, 2_000),
    );
  }

  const analyzerError = parseAnalyzerError(parsedJson);

  if (analyzerError) {
    throw new HttpError(422, analyzerError);
  }

  const parsed = mathAnalysisResultSchema.safeParse(parsedJson);

  if (!parsed.success) {
    throw new HttpError(
      502,
      "Math analyzer returned a payload that violates the shared contract",
      parsed.error.issues,
    );
  }

  return parsed.data;
};
