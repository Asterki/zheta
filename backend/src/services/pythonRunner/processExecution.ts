import { spawn, type ChildProcess } from "node:child_process";

import type { ProcessOutcome } from "./types";

const buildChildEnv = (workspace: string): NodeJS.ProcessEnv => ({
  ...(process.env.PATH ? { PATH: process.env.PATH } : {}),
  ...(process.env.SYSTEMROOT ? { SYSTEMROOT: process.env.SYSTEMROOT } : {}),
  ...(process.env.WINDIR ? { WINDIR: process.env.WINDIR } : {}),
  TEMP: workspace,
  TMP: workspace,
  TMPDIR: workspace,
});

const killProcessTree = (child: ChildProcess): void => {
  const pid = child.pid;

  if (pid === undefined) {
    return;
  }

  if (process.platform === "win32") {
    const killer = spawn("taskkill", ["/PID", String(pid), "/T", "/F"], {
      windowsHide: true,
      stdio: "ignore",
    });

    killer.on("error", () => undefined);
    child.kill();
    return;
  }

  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    child.kill("SIGKILL");
  }
};

export const runProcess = (
  pythonBinary: string,
  harnessPath: string,
  payloadPath: string,
  workspace: string,
  timeoutMs: number,
  maxOutputBytes: number,
): Promise<ProcessOutcome> => {
  const startedAt = performance.now();

  return new Promise<ProcessOutcome>((resolve) => {
    const child = spawn(
      pythonBinary,
      ["-I", "-S", "-B", "-u", "-X", "utf8", harnessPath, payloadPath],
      {
        cwd: workspace,
        env: buildChildEnv(workspace),
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
        detached: process.platform !== "win32",
      },
    );

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let timedOut = false;
    let outputExceeded = false;
    let spawnError: Error | undefined;
    let settled = false;
    let timeoutTimer: NodeJS.Timeout | undefined;
    let hardKillTimer: NodeJS.Timeout | undefined;

    const finish = (exitCode: number | null, signal: NodeJS.Signals | null): void => {
      if (settled) {
        return;
      }

      settled = true;

      if (timeoutTimer) {
        clearTimeout(timeoutTimer);
      }

      if (hardKillTimer) {
        clearTimeout(hardKillTimer);
      }

      resolve({
        exitCode,
        signal,
        stdout: Buffer.concat(stdoutChunks).toString("utf8"),
        stderr: Buffer.concat(stderrChunks).toString("utf8"),
        timedOut,
        outputExceeded,
        ...(spawnError ? { spawnError } : {}),
        durationMs: performance.now() - startedAt,
      });
    };

    const collect =
      (chunks: Buffer[], stream: "stdout" | "stderr") =>
      (chunk: Buffer): void => {
        if (outputExceeded) {
          return;
        }

        if (stream === "stdout") {
          stdoutBytes += chunk.length;

          if (stdoutBytes > maxOutputBytes) {
            outputExceeded = true;
            killProcessTree(child);
            return;
          }
        } else {
          stderrBytes += chunk.length;

          if (stderrBytes > maxOutputBytes) {
            outputExceeded = true;
            killProcessTree(child);
            return;
          }
        }

        chunks.push(chunk);
      };

    child.stdout?.on("data", collect(stdoutChunks, "stdout"));
    child.stderr?.on("data", collect(stderrChunks, "stderr"));

    child.once("error", (error: Error) => {
      spawnError = error;
      finish(null, null);
    });

    child.once("close", (code: number | null, signal: NodeJS.Signals | null) => {
      finish(code, signal);
    });

    timeoutTimer = setTimeout(() => {
      timedOut = true;
      killProcessTree(child);
    }, timeoutMs);

    hardKillTimer = setTimeout(() => {
      killProcessTree(child);
    }, timeoutMs + 3000);
  });
};
